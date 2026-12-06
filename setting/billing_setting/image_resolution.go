package billing_setting

import (
	"fmt"
	"math"
	"strings"
	"sync/atomic"

	"github.com/QuantumNous/new-api/common"
)

const ImageResolutionPricesOptionKey = "billing_setting.image_resolution_prices"

// ImageResolutionTier sets the price for one exact output dimension.
type ImageResolutionTier struct {
	Width  int     `json:"width"`
	Height int     `json:"height"`
	Price  float64 `json:"price"`
}

// ImageResolutionPrice is immutable after publication as a pricing snapshot.
type ImageResolutionPrice struct {
	FallbackPrice float64               `json:"fallback_price"`
	Tiers         []ImageResolutionTier `json:"tiers,omitempty"`
	prices        map[imageResolution]float64
	maxPrice      float64
}

type ImageResolutionPricesConfig map[string]ImageResolutionPrice

type imageResolution struct {
	width  int
	height int
}

type imageResolutionPriceSnapshot struct {
	models map[string]*ImageResolutionPrice
}

var imageResolutionPrices atomic.Pointer[imageResolutionPriceSnapshot]

func init() {
	imageResolutionPrices.Store(&imageResolutionPriceSnapshot{models: map[string]*ImageResolutionPrice{}})
}

// MaxPrice returns the greatest configured price, including the fallback.
func (p *ImageResolutionPrice) MaxPrice() float64 {
	if p == nil {
		return 0
	}
	return p.maxPrice
}

// Price returns the exact-dimension price when present and otherwise the fallback.
func (p *ImageResolutionPrice) Price(width, height int) (float64, bool) {
	if p == nil {
		return 0, false
	}
	price, ok := p.prices[imageResolution{width: width, height: height}]
	if ok {
		return price, true
	}
	return p.FallbackPrice, false
}

// GetImageResolutionPrice returns the immutable pricing snapshot for an exact model key.
func GetImageResolutionPrice(model string) *ImageResolutionPrice {
	snapshot := imageResolutionPrices.Load()
	if snapshot == nil {
		return nil
	}
	price := snapshot.models[model]
	if price == nil {
		return nil
	}
	copyPrice := *price
	copyPrice.Tiers = append([]ImageResolutionTier(nil), price.Tiers...)
	copyPrice.prices = make(map[imageResolution]float64, len(price.prices))
	for key, value := range price.prices {
		copyPrice.prices[key] = value
	}
	return &copyPrice
}

// ValidateImageResolutionPrices validates an entire replacement map.
func ValidateImageResolutionPrices(value string) error {
	_, err := parseImageResolutionPrices(value)
	return err
}

// UpdateImageResolutionPrices atomically publishes a validated complete replacement.
func UpdateImageResolutionPrices(value string) error {
	models, err := parseImageResolutionPrices(value)
	if err != nil {
		return err
	}
	imageResolutionPrices.Store(&imageResolutionPriceSnapshot{models: models})
	return nil
}

func parseImageResolutionPrices(value string) (map[string]*ImageResolutionPrice, error) {
	trimmed := strings.TrimSpace(value)
	if common.GetJsonType(common.RawMessage(trimmed)) != "object" {
		return nil, fmt.Errorf("image resolution prices must be a JSON object")
	}
	var raw map[string]common.RawMessage
	if err := common.UnmarshalJsonStr(trimmed, &raw); err != nil {
		return nil, fmt.Errorf("parse image resolution prices: %w", err)
	}
	models := make(map[string]*ImageResolutionPrice, len(raw))
	for model, rawPrice := range raw {
		if strings.TrimSpace(model) == "" {
			return nil, fmt.Errorf("image resolution pricing model name must not be empty")
		}
		var fields map[string]common.RawMessage
		if err := common.Unmarshal(rawPrice, &fields); err != nil {
			return nil, fmt.Errorf("parse image resolution pricing for %q: %w", model, err)
		}
		fallbackRaw, hasFallback := fields["fallback_price"]
		if !hasFallback {
			return nil, fmt.Errorf("fallback_price for %q is required", model)
		}
		for field := range fields {
			if field != "fallback_price" && field != "tiers" {
				return nil, fmt.Errorf("unknown field %q for %q", field, model)
			}
		}
		if tiersRaw, ok := fields["tiers"]; ok {
			if common.GetJsonType(tiersRaw) != "array" {
				return nil, fmt.Errorf("tiers for %q must be an array", model)
			}
			var rawTiers []common.RawMessage
			if err := common.Unmarshal(tiersRaw, &rawTiers); err != nil {
				return nil, fmt.Errorf("tiers for %q must be an array", model)
			}
			for index, rawTier := range rawTiers {
				var tierFields map[string]common.RawMessage
				if err := common.Unmarshal(rawTier, &tierFields); err != nil {
					return nil, fmt.Errorf("tier %d for %q must be an object", index, model)
				}
				priceRaw, hasPrice := tierFields["price"]
				if !hasPrice || common.GetJsonType(priceRaw) != "number" {
					return nil, fmt.Errorf("tier %d price for %q must be a number", index, model)
				}
			}
		}
		var price ImageResolutionPrice
		if err := common.Unmarshal(rawPrice, &price); err != nil {
			return nil, fmt.Errorf("parse image resolution pricing for %q: %w", model, err)
		}
		if common.GetJsonType(fallbackRaw) != "number" || math.IsNaN(price.FallbackPrice) || math.IsInf(price.FallbackPrice, 0) || price.FallbackPrice < 0 || price.FallbackPrice > 1_000_000 {
			return nil, fmt.Errorf("fallback_price for %q must be between 0 and 1000000", model)
		}
		price.prices = make(map[imageResolution]float64, len(price.Tiers))
		price.maxPrice = price.FallbackPrice
		for _, tier := range price.Tiers {
			if tier.Width < 1 || tier.Width > 65535 || tier.Height < 1 || tier.Height > 65535 {
				return nil, fmt.Errorf("tier dimensions for %q must be between 1 and 65535", model)
			}
			if math.IsNaN(tier.Price) || math.IsInf(tier.Price, 0) || tier.Price < 0 || tier.Price > 1_000_000 {
				return nil, fmt.Errorf("tier price for %q must be between 0 and 1000000", model)
			}
			key := imageResolution{width: tier.Width, height: tier.Height}
			if _, duplicate := price.prices[key]; duplicate {
				return nil, fmt.Errorf("duplicate image resolution tier %dx%d for %q", tier.Width, tier.Height, model)
			}
			price.prices[key] = tier.Price
			if tier.Price > price.maxPrice {
				price.maxPrice = tier.Price
			}
		}
		models[model] = &price
	}
	return models, nil
}
