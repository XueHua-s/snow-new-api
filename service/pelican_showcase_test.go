package service

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPelicanShowcasePublishesCatalogMetadataAndSandboxArtwork(t *testing.T) {
	const privateGroup = "snow-pool-default-gemini-provider-ultra-g41-0.9x"
	const accessKey = "fixture-service-key"
	const date = "2026-12-08T03:02:01Z"
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		assert.Equal(t, "Bearer "+accessKey, request.Header.Get("Authorization"))
		if request.URL.Path == pelicanSourcePath+"/items/123" {
			_, _ = io.WriteString(w, `{"code":0,"data":{"id":123,"response_text":"<html><body><svg><circle id='bird'></circle></svg><button id='play'>Play</button><script>requestAnimationFrame(()=>document.getElementById('play'))</script></body></html>"}}`)
			return
		}
		assert.Equal(t, pelicanSourcePath, request.URL.Path)
		_, _ = io.WriteString(w, `{"code":0,"data":{"enabled":true,"groups":[{"name":"`+privateGroup+`","id":987,"items":[{"id":123,"model_id":"gemini-example","reasoning_effort":"high","latency_ms":1234,"generated_at":"`+date+`"},{"id":124,"model_id":"gpt-private-account-route","generated_at":"`+date+`"}]}]}}`)
	}))
	defer origin.Close()
	source, err := url.Parse(origin.URL)
	require.NoError(t, err)
	feed := &pelicanShowcase{
		source: source, key: accessKey, client: *origin.Client(),
		models: func() map[string]struct{} { return map[string]struct{}{"gemini-example": {}} },
	}
	ctx := context.Background()
	snapshot, err := feed.snapshot(ctx)
	require.NoError(t, err)
	require.Len(t, snapshot.results, 1, "hide model-like values outside the public catalog")
	result := snapshot.results[0]
	assert.Equal(t, "gemini", result.Family)
	assert.Equal(t, "gemini-example", result.Model)
	assert.Equal(t, "high", result.Effort)
	assert.EqualValues(t, 1234, result.LatencyMS)
	assert.Equal(t, date, result.GeneratedAt.Format("2006-01-02T15:04:05Z"))
	assert.Regexp(t, "^[a-f0-9]{32}$", result.PreviewID)

	_, err = feed.preview(ctx, "123")
	require.ErrorIs(t, err, ErrPelicanPreviewNotFound)
	artwork, err := feed.preview(ctx, result.PreviewID)
	require.NoError(t, err)
	assert.Contains(t, artwork.HTML, "requestAnimationFrame")
	assert.Contains(t, artwork.HTML, `<button id="play">Play</button>`)
	assert.NotContains(t, artwork.HTML, privateGroup)
}

func TestPelicanArtworkFiltersSensitiveInformation(t *testing.T) {
	for _, content := range []string{
		`<p>fixture-service-key</p>`,
		`<script>const group = 'private-artwork-group'</script>`,
		`<style>p::after{content:'private-artwork-group'}</style>`,
		`<p>https://private.example.test/</p>`,
		`<p>&#112;rivate-artwork-group</p>`,
	} {
		artwork := sanitizePelicanArtwork("<html><body><svg></svg>"+content+"</body></html>", "fixture-service-key", []string{"private-artwork-group"})
		assert.Empty(t, artwork.HTML)
	}
}

func TestPelicanArtworkPreservesInlineAnimationStructure(t *testing.T) {
	artwork := sanitizePelicanArtwork(`Notes before the artwork.
<!doctype html><html><head><meta charset="utf-8"><style>.bird { fill: blue }</style></head><body class="theme"><svg viewBox="0 0 10 10"><circle id="bird" r="4"></circle></svg><button id="play" onclick="start()">Play</button><script src="other.js"></script><script>requestAnimationFrame(() => document.getElementById('bird'))</script></body></html>
Notes after the artwork.`, "fixture-service-key", nil)
	require.NotEmpty(t, artwork.HTML)
	assert.Contains(t, artwork.HTML, `viewBox="0 0 10 10"`)
	assert.Contains(t, artwork.HTML, `<body class="theme">`)
	assert.Contains(t, artwork.HTML, `<button id="play">Play</button>`)
	assert.Contains(t, artwork.HTML, "requestAnimationFrame")
	assert.Contains(t, artwork.HTML, ".bird { fill: blue }")
	assert.NotContains(t, artwork.HTML, "onclick")
	assert.NotContains(t, artwork.HTML, "other.js")
	assert.NotContains(t, artwork.HTML, "Notes")
}
