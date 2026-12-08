package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestPelicanShowcasePublicFieldsAndPreview(t *testing.T) {
	const privateGroup = "snow-pool-default-gemini-provider-ultra-g41-0.9x"
	const accessKey = "fixture-service-key"
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		if request.Header.Get("Authorization") != "Bearer "+accessKey {
			t.Error("missing server-side authorization")
		}
		switch request.URL.Path {
		case pelicanSourcePath:
			w.Write([]byte(`{"code":0,"data":{"enabled":true,"groups":[{"name":"` + privateGroup + `","id":987,"items":[{"id":123,"model_id":"gemini-example","reasoning_effort":"high","latency_ms":1234,"generated_at":"2026-12-08T03:02:01Z"},{"id":124,"model_id":"private-model","generated_at":"2026-12-08T03:02:01Z"}]}]}}`))
		case pelicanSourcePath + "/items/123":
			w.Write([]byte(`{"code":0,"data":{"id":123,"response_text":"<svg viewBox='0 0 100 100'><title>` + privateGroup + `</title><defs><linearGradient id='` + privateGroup + `'><stop offset='0%' stop-color='#ffccaa'/></linearGradient></defs><circle cx='50' cy='50' r='40' fill='url(#` + privateGroup + `)'/></svg>"}}`))
		default:
			t.Error("unexpected source path", request.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer origin.Close()
	source, err := url.Parse(origin.URL)
	if err != nil {
		t.Fatal(err)
	}
	feed := &pelicanShowcase{source: source, key: accessKey, client: *origin.Client()}
	snapshot, err := feed.snapshot(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.results) != 1 || snapshot.results[0].Family != "gemini" || snapshot.results[0].Model != "gemini-example" || snapshot.results[0].Effort != "high" {
		t.Fatalf("unexpected showcase results: %+v", snapshot.results)
	}
	ref := snapshot.results[0].PreviewID
	artwork, err := feed.preview(context.Background(), ref)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(string(artwork), "<!doctype html>") {
		t.Fatalf("invalid artwork document: %s", artwork)
	}
	for _, private := range []string{privateGroup, "internal", "<title", "<text"} {
		if strings.Contains(string(artwork), private) {
			t.Errorf("preview includes %s", private)
		}
	}
	if !strings.Contains(string(artwork), "<circle") || !strings.Contains(string(artwork), "Content-Security-Policy") {
		t.Errorf("preview lost drawing: %s", artwork)
	}
	if _, err = feed.preview(context.Background(), "123"); err != ErrPelicanPreviewNotFound {
		t.Errorf("expected opaque preview ID check, got %v", err)
	}
}

func TestPelicanArtworkHTMLKeepsAnimationInsideSandbox(t *testing.T) {
	raw := `<!doctype html><html><head><style>@keyframes drift { from { transform: translateX(0px) } to { transform: translateX(10px) } } .bird { animation: drift 2s infinite } </style></head><body><svg viewBox="0 0 100 100"><circle class="bird" cx="50" cy="50" r="20"/></svg><script>requestAnimationFrame(() => document.querySelector('.bird').setAttribute('data-frame', '1'))</script><script src="https://example.invalid/evil.js"></script></body></html>`
	result := pelicanArtworkHTML(raw)
	text := string(result)
	for _, expected := range []string{"@keyframes drift", "animation: drift", "<script>", "requestAnimationFrame", "sandbox allow-scripts"} {
		if !strings.Contains(text, expected) {
			t.Errorf("animated artwork lost %s: %s", expected, text)
		}
	}
	if strings.Contains(text, "evil.js") || strings.Contains(text, "connect-src &#39;none&#39;") == false {
		t.Errorf("unsafe artwork content escaped isolation: %s", text)
	}
}
