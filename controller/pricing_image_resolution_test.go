package controller

import (
	"net/http"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPricingShowsLiveImageResolutionQuotes(t *testing.T) {
	fixture := setupImageBillingHTTP(t)
	require.NoError(t, model.DB.AutoMigrate(&model.Model{}, &model.Vendor{}))
	fixture.engine.GET("/api/pricing", GetPricing)
	for _, row := range []struct{ name, group string }{
		{"gpt-image-2.6", "default"}, {"gpt-image-2.5", "default"},
		{"gpt-image-2-private", "catalog-private-test"}, {"catalog-text", "default"},
	} {
		channel := model.Channel{Name: row.name, Models: row.name, Group: row.group, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled}
		require.NoError(t, model.DB.Create(&channel).Error)
		require.NoError(t, channel.AddAbilities(nil))
	}
	model.InvalidatePricingCache()
	t.Cleanup(model.InvalidatePricingCache)
	prices := `{"gpt-image-2.6":{"fallback_price":0,"tiers":[{"width":4096,"height":4096,"price":0.19},{"width":1254,"height":1254,"price":0},{"width":3840,"height":2160,"price":0.19},{"width":2048,"height":2048,"price":0.14}]},"gpt-image-2-private":{"fallback_price":1},"catalog-text":{"fallback_price":1}}`
	requireImagePriceSave(t, fixture.savePrices(prices), prices)
	t.Cleanup(func() { assert.NoError(t, billing_setting.UpdateImageResolutionPrices("{}")) })

	response := fixture.request(http.MethodGet, "/api/pricing", "", "")
	require.Equal(t, http.StatusOK, response.Code)
	var payload struct {
		Success bool                                            `json:"success"`
		Data    []model.Pricing                                 `json:"data"`
		Quotes  map[string]billing_setting.ImageResolutionQuote `json:"image_resolution_prices"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	require.True(t, payload.Success)
	var models []string
	for _, row := range payload.Data {
		models = append(models, row.ModelName)
	}
	assert.ElementsMatch(t, []string{"gpt-image-2.6", "gpt-image-2.5", "catalog-text"}, models)
	assert.Equal(t, map[string]billing_setting.ImageResolutionQuote{
		"gpt-image-2.6": {FallbackPrice: 0, Tiers: []billing_setting.ImageResolutionTier{
			{Width: 1254, Height: 1254, Price: 0}, {Width: 2048, Height: 2048, Price: .14},
			{Width: 3840, Height: 2160, Price: .19}, {Width: 4096, Height: 4096, Price: .19},
		}},
	}, payload.Quotes)

	requireImagePriceSave(t, fixture.savePrices("{}"), "{}")
	response = fixture.request(http.MethodGet, "/api/pricing", "", "")
	require.Equal(t, http.StatusOK, response.Code)
	assert.NotContains(t, response.Body.String(), "image_resolution_prices")
}
