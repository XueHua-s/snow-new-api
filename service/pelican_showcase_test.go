package service

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPelicanShowcasePublishesCatalogMetadataAndReviewedMedia(t *testing.T) {
	const privateGroup = "snow-pool-default-gemini-provider-ultra-g41-0.9x"
	const accessKey = "fixture-service-key"
	const date = "2026-12-08T03:02:01Z"
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		assert.Equal(t, "Bearer "+accessKey, request.Header.Get("Authorization"))
		assert.Equal(t, pelicanSourcePath, request.URL.Path, "public previews must never fetch raw artwork")
		_, _ = io.WriteString(w, `{"code":0,"data":{"enabled":true,"groups":[{"name":"`+privateGroup+`","id":987,"items":[{"id":123,"model_id":"gemini-example","reasoning_effort":"high","latency_ms":1234,"generated_at":"`+date+`"},{"id":124,"model_id":"gpt-private-account-route","generated_at":"`+date+`"}]}]}}`)
	}))
	defer origin.Close()
	source, err := url.Parse(origin.URL)
	require.NoError(t, err)
	feed := &pelicanShowcase{
		source: source, key: accessKey, client: *origin.Client(), media: t.TempDir(),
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
	_, err = feed.preview(ctx, result.PreviewID)
	require.ErrorIs(t, err, ErrPelicanPreviewNotFound)
	filename := filepath.Join(feed.media, result.PreviewID+".webm")
	require.NoError(t, os.WriteFile(filename, []byte("<script></script>"), 0o600))
	_, err = feed.preview(ctx, result.PreviewID)
	require.ErrorIs(t, err, ErrPelicanPreviewNotFound)

	webm := []byte{0x1a, 0x45, 0xdf, 0xa3, 0x01}
	require.NoError(t, os.WriteFile(filename, webm, 0o600))
	file, err := feed.preview(ctx, result.PreviewID)
	require.NoError(t, err)
	defer file.Close()
	contents, err := io.ReadAll(file)
	require.NoError(t, err)
	assert.Equal(t, webm, contents)
}
