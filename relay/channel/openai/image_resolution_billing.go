package openai

import (
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"strings"

	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/tidwall/gjson"
	_ "golang.org/x/image/webp"
)

const maxImageInspectionBytes = 8 << 20

func inspectImageResolutionBody(body []byte, info *relaycommon.RelayInfo) (service.ImageResolutionSettlement, error) {
	result := service.ImageResolutionSettlement{RequestedCount: info.ImageResolutionRequested}
	if !gjson.ValidBytes(body) {
		return result, errors.New("invalid image response JSON")
	}
	root := gjson.ParseBytes(body)
	if !root.IsObject() || root.Get("error").Type != gjson.Null {
		return result, errors.New("invalid image response envelope")
	}
	data := root.Get("data")
	switch {
	case data.Type == gjson.Null:
		return result, nil
	case data.IsArray(), data.IsObject():
	default:
		return result, errors.New("image data must be an object or array")
	}

	var entryErr error
	inspect := func(entry gjson.Result) bool {
		if len(result.Images) == dto.MaxImageN {
			entryErr = fmt.Errorf("image response contains more than %d images", dto.MaxImageN)
			return false
		}
		url, b64 := entry.Get("url"), entry.Get("b64_json")
		if !entry.IsObject() || (url.Type != gjson.Null && url.Type != gjson.String) || (b64.Type != gjson.Null && b64.Type != gjson.String) {
			entryErr = errors.New("invalid image data entry")
			return false
		}
		item := service.ImageResolutionImage{}
		switch {
		case strings.TrimSpace(b64.Str) != "":
			item.Width, item.Height = decodeImageDimensions(b64.Str)
			if item.Width == 0 {
				item.FallbackReason = "unreadable_dimensions"
			}
		case strings.TrimSpace(url.Str) != "":
			item.FallbackReason = "url_only"
		default:
			entryErr = errors.New("image data entry has no URL or b64_json")
			return false
		}
		var exact bool
		item.UnitPrice, exact = info.ImageResolutionPrice.Price(item.Width, item.Height)
		if !exact && item.FallbackReason == "" {
			item.FallbackReason = "unpriced_resolution"
		}
		result.Images = append(result.Images, item)
		return true
	}
	if data.IsObject() {
		inspect(data)
	} else {
		data.ForEach(func(_, entry gjson.Result) bool { return inspect(entry) })
	}
	result.ActualCount = len(result.Images)
	return result, entryErr
}

func decodeImageDimensions(value string) (int, int) {
	value = strings.TrimSpace(value)
	if strings.HasPrefix(value, "data:") {
		_, payload, found := strings.Cut(value, ",")
		if !found {
			return 0, 0
		}
		value = payload
	}
	encoded := io.LimitReader(strings.NewReader(value), int64(base64.StdEncoding.EncodedLen(maxImageInspectionBytes)))
	decoded := base64.NewDecoder(base64.StdEncoding, encoded)
	config, _, err := image.DecodeConfig(io.LimitReader(decoded, maxImageInspectionBytes))
	if err != nil || config.Width <= 0 || config.Height <= 0 {
		return 0, 0
	}
	return config.Width, config.Height
}
