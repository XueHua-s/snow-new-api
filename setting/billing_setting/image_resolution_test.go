package billing_setting

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestImageResolutionPriceValidationAndLookup(t *testing.T) {
	previous := imageResolutionPrices.Load()
	t.Cleanup(func() { imageResolutionPrices.Store(previous) })

	raw := `{"image-model":{"fallback_price":0,"tiers":[]},"other-model":{"fallback_price":9.5,"tiers":[{"width":1024,"height":768,"price":13},{"width":2048,"height":1024,"price":7}]}}`
	require.NoError(t, UpdateImageResolutionPrices(raw))
	assert.Nil(t, GetImageResolutionPrice("Image-model"), "model names are exact keys")

	zero := GetImageResolutionPrice("image-model")
	require.NotNil(t, zero)
	assert.Equal(t, 0.0, zero.MaxPrice())
	fallback, matched := zero.Price(1024, 768)
	assert.Equal(t, 0.0, fallback)
	assert.False(t, matched, "explicit zero fallback remains a valid configured price")

	price := GetImageResolutionPrice("other-model")
	require.NotNil(t, price)
	assert.Equal(t, 13.0, price.MaxPrice())
	tierPrice, matched := price.Price(1024, 768)
	assert.Equal(t, 13.0, tierPrice)
	assert.True(t, matched)
	fallback, matched = price.Price(768, 1024)
	assert.Equal(t, 9.5, fallback)
	assert.False(t, matched)
}

func TestImageResolutionPricesRejectInvalidValues(t *testing.T) {
	invalid := []string{
		`[]`, `null`, `{"m":{"tiers":[]}}`,
		`{"m":{"fallback_price":-0.1}}`, `{"m":{"fallback_price":1000000.1}}`,
		`{"m":{"fallback_price":1,"tiers":null}}`,
		`{"m":{"fallback_price":1,"tiers":[{"width":0,"height":1,"price":1}]}}`,
		`{"m":{"fallback_price":1,"tiers":[{"width":65536,"height":1,"price":1}]}}`,
		`{"m":{"fallback_price":1,"tiers":[{"width":1,"height":1}]}}`,
		`{"m":{"fallback_price":1,"tiers":[{"width":1,"height":1,"price":null}]}}`,
		`{"m":{"fallback_price":1,"tiers":[{"width":1,"height":1,"price":-1}]}}`,
		`{"m":{"fallback_price":1,"tiers":[{"width":1,"height":1,"price":1000001}]}}`,
		`{"m":{"fallback_price":1,"tiers":[{"width":1,"height":2,"price":1},{"width":1,"height":2,"price":2}]}}`,
		`{"m":{"fallback_price":1,"unexpected":true}}`,
	}
	for _, raw := range invalid {
		t.Run(raw, func(t *testing.T) {
			assert.Error(t, ValidateImageResolutionPrices(raw))
		})
	}
	for _, raw := range []string{
		`{"m":{"fallback_price":0}}`,
		`{"m":{"fallback_price":1000000,"tiers":[{"width":65535,"height":65535,"price":0}]}}`,
		`{"m":{"fallback_price":1,"tiers":[]}}`,
	} {
		t.Run("valid "+raw, func(t *testing.T) {
			assert.NoError(t, ValidateImageResolutionPrices(raw))
		})
	}
}

func TestInvalidUpdatePreservesSnapshot(t *testing.T) {
	previous := imageResolutionPrices.Load()
	t.Cleanup(func() { imageResolutionPrices.Store(previous) })
	require.NoError(t, UpdateImageResolutionPrices(`{"snapshot-test":{"fallback_price":4}}`))
	current := GetImageResolutionPrice("snapshot-test")
	require.NotNil(t, current)
	require.Error(t, UpdateImageResolutionPrices(`{"snapshot-test":{"tiers":[]}}`))
	loaded := GetImageResolutionPrice("snapshot-test")
	require.NotNil(t, loaded)
	fallback, matched := loaded.Price(1, 1)
	assert.Equal(t, 4.0, fallback, "invalid config must not replace live snapshot")
	assert.False(t, matched)
	assert.Equal(t, current.MaxPrice(), loaded.MaxPrice())
}
