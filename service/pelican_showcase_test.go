package service

import (
	"context"
	"encoding/xml"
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
			w.Write([]byte(`{"code":0,"data":{"id":123,"response_text":"<svg viewBox='0 0 100 100'><title>` + privateGroup + `</title><defs><linearGradient id='` + privateGroup + `'><stop offset='0%' stop-color='#ffccaa'/></linearGradient></defs><circle cx='50' cy='50' r='40' fill='url(#` + privateGroup + `)' data-label='internal'/><text>internal</text></svg>"}}`))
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
	if len(snapshot.results) != 1 || snapshot.results[0].Family != "gemini" || snapshot.results[0].Effort != "high" {
		t.Fatalf("unexpected showcase results: %+v", snapshot.results)
	}
	ref := snapshot.results[0].PreviewID
	artwork, err := feed.preview(context.Background(), ref)
	if err != nil {
		t.Fatal(err)
	}
	var root struct{ XMLName xml.Name }
	if err = xml.Unmarshal(artwork, &root); err != nil || root.XMLName.Local != "svg" {
		t.Fatalf("invalid artwork: %v, %s", err, artwork)
	}
	for _, private := range []string{privateGroup, "internal", "<title", "<text"} {
		if strings.Contains(string(artwork), private) {
			t.Errorf("preview includes %s", private)
		}
	}
	if !strings.Contains(string(artwork), "url(#s1)") || !strings.Contains(string(artwork), "<circle") {
		t.Errorf("preview lost drawing: %s", artwork)
	}
	if _, err = feed.preview(context.Background(), "123"); err != ErrPelicanPreviewNotFound {
		t.Errorf("expected opaque preview ID check, got %v", err)
	}
}
