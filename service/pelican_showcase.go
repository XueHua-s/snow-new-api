package service

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"golang.org/x/sync/singleflight"
)

const pelicanSourcePath = "/api/v1/public/pelican-showcase"
const pelicanShowcaseTTL = 60 * time.Second
const pelicanSourceLimit = 512 << 10

var ErrPelicanPreviewNotFound = errors.New("pelican preview unavailable")

type PelicanResult struct {
	PreviewID   string    `json:"preview_id"`
	Family      string    `json:"family"`
	Model       string    `json:"model"`
	Effort      string    `json:"effort,omitempty"`
	LatencyMS   int64     `json:"latency_ms"`
	GeneratedAt time.Time `json:"generated_at"`
}

var pelicanPublicModelName = regexp.MustCompile(`^(?:gpt|claude|gemini)-[a-z0-9][a-z0-9.-]{0,119}$`)

type pelicanSourceResult struct {
	ID          int64     `json:"id"`
	ModelID     string    `json:"model_id"`
	Effort      string    `json:"reasoning_effort"`
	LatencyMS   int64     `json:"latency_ms"`
	GeneratedAt time.Time `json:"generated_at"`
}

type pelicanSourceArtwork struct {
	ID   int64  `json:"id"`
	HTML string `json:"response_text"`
}

type pelicanManifest struct {
	Enabled bool `json:"enabled"`
	Groups  []struct {
		Name  string                `json:"name"`
		Items []pelicanSourceResult `json:"items"`
	} `json:"groups"`
}

type pelicanSnapshot struct {
	expires time.Time
	results []PelicanResult
	ids     map[string]int64
	private []string
	artwork map[string]PelicanArtwork
}

type pelicanShowcase struct {
	source *url.URL
	key    string
	models func() map[string]struct{}
	client http.Client
	mu     sync.Mutex
	cache  *pelicanSnapshot
	loads  singleflight.Group
}

var newAPIPelican = sync.OnceValue(func() *pelicanShowcase {
	source, err := url.Parse(os.Getenv("PELICAN_SHOWCASE_SOURCE"))
	key := strings.TrimSpace(os.Getenv("PELICAN_SHOWCASE_API_KEY"))
	if err != nil || source == nil || (source.Scheme != "http" && source.Scheme != "https") ||
		source.Host == "" || source.User != nil || source.Path != "" || source.RawQuery != "" || source.Fragment != "" || key == "" {
		return nil
	}
	return &pelicanShowcase{
		source: source,
		key:    key,
		models: publicPelicanModels,
		client: http.Client{
			Timeout: 5 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
})

func PelicanShowcaseResults(ctx context.Context) ([]PelicanResult, error) {
	feed := newAPIPelican()
	if feed == nil {
		return []PelicanResult{}, nil
	}
	snapshot, err := feed.snapshot(ctx)
	if err != nil {
		return nil, err
	}
	return snapshot.results, nil
}

func PelicanShowcasePreview(ctx context.Context, ref string) (PelicanArtwork, error) {
	feed := newAPIPelican()
	if feed == nil {
		return PelicanArtwork{}, ErrPelicanPreviewNotFound
	}
	return feed.preview(ctx, ref)
}

func (p *pelicanShowcase) fetch(path string, dest any) error {
	target := *p.source
	target.Path = pelicanSourcePath + path
	request, err := http.NewRequest(http.MethodGet, target.String(), nil)
	if err != nil {
		return errors.New("pelican source request could not be created")
	}
	request.Header.Set("Authorization", "Bearer "+p.key)
	request.Header.Set("Accept", "application/json")
	response, err := p.client.Do(request)
	if err != nil {
		return errors.New("pelican source unavailable")
	}
	defer response.Body.Close()
	if response.StatusCode == http.StatusNotFound {
		return ErrPelicanPreviewNotFound
	}
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("pelican source returned HTTP %d", response.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, pelicanSourceLimit+1))
	if err != nil || len(body) > pelicanSourceLimit {
		return errors.New("pelican source response could not be read")
	}
	envelope := struct {
		Code *int `json:"code"`
		Data any  `json:"data"`
	}{Data: dest}
	if common.Unmarshal(body, &envelope) != nil || envelope.Code == nil || *envelope.Code != 0 {
		return errors.New("pelican source returned invalid data")
	}
	return nil
}

func publicPelicanModels() map[string]struct{} {
	groups := GetUserUsableGroups("")
	models := make(map[string]struct{})
	for _, price := range model.GetPricing() {
		for _, group := range price.EnableGroup {
			if _, public := groups[group]; public || group == "all" {
				models[price.ModelName] = struct{}{}
				break
			}
		}
	}
	return models
}

func publicPelicanFamily(model string) string {
	family, _, _ := strings.Cut(strings.ToLower(strings.TrimSpace(model)), "-")
	switch family {
	case "gemini", "claude", "gpt":
		return family
	default:
		return ""
	}
}

func (p *pelicanShowcase) snapshot(ctx context.Context) (*pelicanSnapshot, error) {
	p.mu.Lock()
	cached := p.cache
	p.mu.Unlock()
	if cached != nil && time.Now().Before(cached.expires) {
		return cached, nil
	}

	load := p.loads.DoChan("manifest", func() (any, error) {
		p.mu.Lock()
		previous := p.cache
		p.mu.Unlock()
		if previous != nil && time.Now().Before(previous.expires) {
			return previous, nil
		}
		var manifest pelicanManifest
		if err := p.fetch("", &manifest); err != nil {
			return nil, err
		}
		snapshot := &pelicanSnapshot{
			expires: time.Now().Add(pelicanShowcaseTTL), results: []PelicanResult{},
			ids: make(map[string]int64), artwork: make(map[string]PelicanArtwork),
		}
		if manifest.Enabled {
			snapshot.collect(manifest, p.key, p.models())
		}
		p.mu.Lock()
		if previous != nil && slices.Equal(previous.private, snapshot.private) {
			for ref := range snapshot.ids {
				if document, ok := previous.artwork[ref]; ok {
					snapshot.artwork[ref] = document
				}
			}
		}
		p.cache = snapshot
		p.mu.Unlock()
		return snapshot, nil
	})
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case result := <-load:
		if result.Err != nil {
			return nil, result.Err
		}
		return result.Val.(*pelicanSnapshot), nil
	}
}

func (s *pelicanSnapshot) collect(manifest pelicanManifest, key string, models map[string]struct{}) {
	var items []pelicanSourceResult
	for _, group := range manifest.Groups {
		if name := strings.ToLower(strings.TrimSpace(group.Name)); len(name) >= 8 {
			s.private = append(s.private, name)
		}
		items = append(items, group.Items...)
	}
	slices.Sort(s.private)
	slices.SortStableFunc(items, func(a, b pelicanSourceResult) int {
		return b.GeneratedAt.Compare(a.GeneratedAt)
	})
	counts := make(map[string]int)
	for _, item := range items {
		family := publicPelicanFamily(item.ModelID)
		modelName := strings.TrimSpace(item.ModelID)
		_, public := models[modelName]
		if !public || family == "" || !pelicanPublicModelName.MatchString(modelName) || item.ID <= 0 || item.GeneratedAt.IsZero() || counts[family] >= 20 {
			continue
		}
		mac := hmac.New(sha256.New, []byte(key))
		fmt.Fprintf(mac, "pelican-artwork:%d:%d", item.ID, item.GeneratedAt.UnixNano())
		ref := hex.EncodeToString(mac.Sum(nil)[:16])
		if _, exists := s.ids[ref]; exists {
			continue
		}
		effort := strings.ToLower(strings.TrimSpace(item.Effort))
		if !slices.Contains([]string{"minimal", "low", "medium", "high", "xhigh", "max", "adaptive", "none"}, effort) {
			effort = ""
		}
		counts[family]++
		s.ids[ref] = item.ID
		s.results = append(s.results, PelicanResult{ref, family, modelName, effort, max(0, item.LatencyMS), item.GeneratedAt.UTC().Truncate(time.Second)})
	}
}

func (p *pelicanShowcase) preview(ctx context.Context, ref string) (PelicanArtwork, error) {
	if len(ref) != 32 {
		return PelicanArtwork{}, ErrPelicanPreviewNotFound
	}
	if _, err := hex.DecodeString(ref); err != nil {
		return PelicanArtwork{}, ErrPelicanPreviewNotFound
	}
	snapshot, err := p.snapshot(ctx)
	if err != nil {
		return PelicanArtwork{}, err
	}
	id, ok := snapshot.ids[ref]
	if !ok {
		return PelicanArtwork{}, ErrPelicanPreviewNotFound
	}
	load := p.loads.DoChan(ref, func() (any, error) {
		p.mu.Lock()
		document, cached := snapshot.artwork[ref]
		p.mu.Unlock()
		if !cached {
			var artwork pelicanSourceArtwork
			if err := p.fetch(fmt.Sprintf("/items/%d", id), &artwork); err != nil {
				return nil, err
			}
			if artwork.ID != id {
				return nil, ErrPelicanPreviewNotFound
			}
			document = sanitizePelicanArtwork(artwork.HTML, p.key, snapshot.private)
			p.mu.Lock()
			snapshot.artwork[ref] = document
			p.mu.Unlock()
		}
		return document, nil
	})
	select {
	case <-ctx.Done():
		return PelicanArtwork{}, ctx.Err()
	case result := <-load:
		if result.Err != nil {
			return PelicanArtwork{}, result.Err
		}
		document := result.Val.(PelicanArtwork)
		if document.HTML == "" {
			return PelicanArtwork{}, ErrPelicanPreviewNotFound
		}
		return document, nil
	}
}
