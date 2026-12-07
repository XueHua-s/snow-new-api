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

	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestInspectImageResolutionBody(t *testing.T) {
	encodePNG := func(width, height int) string {
		var data bytes.Buffer
		require.NoError(t, png.Encode(&data, image.NewRGBA(image.Rect(0, 0, width, height))))
		return base64.StdEncoding.EncodeToString(data.Bytes())
	}
	exact := service.GeneratedImageDimensions{Width: 11, Height: 13}
	urlOnly := service.GeneratedImageDimensions{URLOnly: true}
	hasBoth := fmt.Sprintf(`{"url":"https://example.com/image.png","b64_json":"%s"}`, encodePNG(11, 13))
	urlObject := `{"url":"https://example.com/image.png"}`
	tests := []struct {
		name string
		body string
		want []service.GeneratedImageDimensions
		bad  bool
	}{
		{name: "one object with URL and base64 counts once", body: `{"data":` + hasBoth + `}`, want: []service.GeneratedImageDimensions{exact}},
		{name: "duplicates remain separate outputs", body: `{"data":[` + hasBoth + `,` + hasBoth + `]}`, want: []service.GeneratedImageDimensions{exact, exact}},
		{name: "mixed readable and unreadable dimensions", body: fmt.Sprintf(`{"data":[%s,%s,{"b64_json":"abcd"},{"b64_json":"%s"}]}`, hasBoth, urlObject, encodePNG(13, 11)), want: []service.GeneratedImageDimensions{
			exact, urlOnly,
			{},
			{Width: 13, Height: 11},
		}},
		{name: "single escaped billing keys", body: fmt.Sprintf(`{"\u0064ata":[{"\u0075rl":"https://example.com/image.png","b64_\u006ason":"%s"}],"\u0065rror":null}`, encodePNG(11, 13)), want: []service.GeneratedImageDimensions{exact}},
		{name: "unrelated provider fields", body: `{"data":[{"url":"https://example.com/image.png","size":1,"size":2}],"metadata":{"data":[],"DATA":null}}`, want: []service.GeneratedImageDimensions{urlOnly}},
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
			got, err := inspectImageResolutionBody([]byte(tt.body))
			if tt.bad {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tt.want, got)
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
			_, err := inspectImageResolutionBody([]byte(tt.body))
			require.ErrorContains(t, err, fmt.Sprintf("image response field %q", tt.field))
		})
	}
}

func TestOpenaiImageHandlerDoesNotForwardAmbiguousResolutionResponse(t *testing.T) {
	body := `{"data":null,"data":[{"url":"https://example.com/image.png"}]}`
	c, recorder, resp, info := newImageTestContext(t, body, "application/json", false)
	info.ImageResolutionPrice = new(billing_setting.ImageResolutionPrice)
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
