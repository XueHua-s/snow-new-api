package model

import (
	"testing"

	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateOptionValueImageResolutionPrices(t *testing.T) {
	require.NoError(t, validateOptionValue(billing_setting.ImageResolutionPricesOptionKey, `{"model":{"fallback_price":0}}`))
	require.Error(t, validateOptionValue(billing_setting.ImageResolutionPricesOptionKey, `{"model":{"tiers":[]}}`))
}

func TestUpdateOptionRejectsInvalidImageResolutionPricesBeforePersistence(t *testing.T) {
	db := useFrontendOptionMigrationDB(t)
	key := billing_setting.ImageResolutionPricesOptionKey
	assert.Error(t, UpdateOption(key, `{"model":{"fallback_price":-1}}`))
	var option Option
	assert.Error(t, db.Where(&Option{Key: key}).First(&option).Error)
}
