package openai

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"strings"
	"testing"

	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestInspectImageResolutionBody(t *testing.T) {
	const modelName = "test-inspect-image-resolution"
	require.NoError(t, billing_setting.UpdateImageResolutionPrices(`{"test-inspect-image-resolution":{"fallback_price":0.07,"tiers":[{"width":11,"height":13,"price":0.03}]}}`))
	t.Cleanup(func() { assert.NoError(t, billing_setting.UpdateImageResolutionPrices(`{}`)) })
	info := &relaycommon.RelayInfo{
		ImageResolutionPrice:     billing_setting.GetImageResolutionPrice(modelName),
		ImageResolutionRequested: 1,
	}
	require.NotNil(t, info.ImageResolutionPrice)

	encodePNG := func(width, height int) string {
		var data bytes.Buffer
		require.NoError(t, png.Encode(&data, image.NewRGBA(image.Rect(0, 0, width, height))))
		return base64.StdEncoding.EncodeToString(data.Bytes())
	}
	exact := service.ImageResolutionImage{Width: 11, Height: 13, UnitPrice: 0.03}
	urlOnly := service.ImageResolutionImage{UnitPrice: 0.07, FallbackReason: "url_only"}
	hasBoth := fmt.Sprintf(`{"url":"https://example.com/image.png","b64_json":"%s"}`, encodePNG(11, 13))
	urlObject := `{"url":"https://example.com/image.png"}`
	tests := []struct {
		name string
		body string
		want []service.ImageResolutionImage
		bad  bool
	}{
		{name: "one object with URL and base64 counts once", body: `{"data":` + hasBoth + `}`, want: []service.ImageResolutionImage{exact}},
		{name: "duplicates remain separate outputs", body: `{"data":[` + hasBoth + `,` + hasBoth + `]}`, want: []service.ImageResolutionImage{exact, exact}},
		{name: "mixed exact and fallback prices", body: fmt.Sprintf(`{"data":[%s,%s,{"b64_json":"abcd"},{"b64_json":"%s"}]}`, hasBoth, urlObject, encodePNG(13, 11)), want: []service.ImageResolutionImage{
			exact, urlOnly,
			{UnitPrice: 0.07, FallbackReason: "unreadable_dimensions"},
			{Width: 13, Height: 11, UnitPrice: 0.07, FallbackReason: "unpriced_resolution"},
		}},
		{name: "single escaped billing keys", body: fmt.Sprintf(`{"\u0064ata":[{"\u0075rl":"https://example.com/image.png","b64_\u006ason":"%s"}],"\u0065rror":null}`, encodePNG(11, 13)), want: []service.ImageResolutionImage{exact}},
		{name: "unrelated provider fields", body: `{"data":[{"url":"https://example.com/image.png","size":1,"size":2}],"metadata":{"data":[],"DATA":null}}`, want: []service.ImageResolutionImage{urlOnly}},
		{name: "missing data", body: `{}`},
		{name: "null data", body: `{"data":null}`},
		{name: "empty array", body: `{"data":[]}`},
		{name: "wrong data type", body: `{"data":4}`, bad: true},
		{name: "wrong field type", body: `{"data":[{"url":true,"b64_json":"abcd"}]}`, bad: true},
		{name: "entry missing image", body: `{"data":[{"url":" "}]}`, bad: true},
		{name: "upstream error object", body: `{"error":{"message":"image generation failed"}}`, bad: true},
		{name: "over-limit output count", body: `{"data":[` + strings.Repeat(urlObject+`,`, dto.MaxImageN) + urlObject + `]}`, bad: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := inspectImageResolutionBody([]byte(tt.body), info)
			if tt.bad {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, info.ImageResolutionRequested, got.RequestedCount)
			assert.Equal(t, len(tt.want), got.ActualCount)
			assert.Equal(t, tt.want, got.Images)
		})
	}
}

func TestInspectImageResolutionBodyRejectsAmbiguousFields(t *testing.T) {
	const imageURL = `{"url":"https://example.com/image.png"}`
	tests := []struct {
		name  string
		body  string
		field string
	}{
		{name: "duplicate data after null", body: `{"data":null,"data":[` + imageURL + `]}`, field: "data"},
		{name: "escaped duplicate data", body: `{"data":null,"\u0064ata":[` + imageURL + `]}`, field: "data"},
		{name: "case alias for data", body: `{"data":null,"DATA":[` + imageURL + `]}`, field: "data"},
		{name: "duplicate error after null", body: `{"error":null,"error":null}`, field: "error"},
		{name: "case alias for error", body: `{"Error":null}`, field: "error"},
		{name: "duplicate URL", body: `{"data":{"url":"https://example.com/image.png","url":null}}`, field: "url"},
		{name: "case alias for URL", body: `{"data":{"URL":"https://example.com/image.png"}}`, field: "url"},
		{name: "escaped duplicate base64", body: `{"data":[{"b64_json":"abcd","b64_\u006ason":"efgh"}]}`, field: "b64_json"},
		{name: "case alias for base64", body: `{"data":[{"url":"https://example.com/image.png","B64_JSON":"abcd"}]}`, field: "b64_json"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			info := &relaycommon.RelayInfo{ImageResolutionRequested: 1}
			_, err := inspectImageResolutionBody([]byte(tt.body), info)
			require.ErrorContains(t, err, fmt.Sprintf("image response field %q", tt.field))
		})
	}
}

func TestOpenaiImageHandlerDoesNotForwardAmbiguousResolutionResponse(t *testing.T) {
	body := `{"data":null,"data":[{"url":"https://example.com/image.png"}]}`
	c, recorder, resp, info := newImageTestContext(t, body, "application/json", false)
	info.ImageResolutionPrice = &billing_setting.ImageResolutionPrice{FallbackPrice: 0.07}
	info.ImageResolutionRequested = 1

	usage, err := OpenaiImageHandler(c, info, resp)

	require.NotNil(t, err)
	assert.Equal(t, http.StatusBadGateway, err.StatusCode)
	assert.Nil(t, usage)
	assert.Empty(t, recorder.Body.String())
}

func TestDecodeImageDimensionsReadsLargeBase64Prefix(t *testing.T) {
	var data bytes.Buffer
	require.NoError(t, png.Encode(&data, image.NewRGBA(image.Rect(0, 0, 9, 17))))
	data.Write(make([]byte, maxImageInspectionBytes+1))
	encoded := "data:image/png;base64," + base64.StdEncoding.EncodeToString(data.Bytes())
	width, height := decodeImageDimensions(encoded)
	assert.Equal(t, 9, width)
	assert.Equal(t, 17, height)
}
