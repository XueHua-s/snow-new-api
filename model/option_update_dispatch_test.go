package model

import (
	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestUpdateOptionMapUpdatesScalarEnabledFlags(t *testing.T) {
	oldStripe, oldWaffo := setting.StripePromotionCodesEnabled, setting.WaffoEnabled
	t.Cleanup(func() { setting.StripePromotionCodesEnabled = oldStripe; setting.WaffoEnabled = oldWaffo })
	require.NoError(t, updateOptionMap("StripePromotionCodesEnabled", "true"))
	require.True(t, setting.StripePromotionCodesEnabled)
	require.NoError(t, updateOptionMap("WaffoEnabled", "true"))
	require.True(t, setting.WaffoEnabled)
}
