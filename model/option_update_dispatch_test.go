package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting"
	"github.com/stretchr/testify/require"
)

func TestUpdateOptionMapUpdatesScalarEnabledFlags(t *testing.T) {
	oldStripe, oldWaffo := setting.StripePromotionCodesEnabled, setting.WaffoEnabled
	common.OptionMapRWMutex.Lock()
	oldOptions := common.OptionMap
	common.OptionMap = make(map[string]string)
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		setting.StripePromotionCodesEnabled = oldStripe
		setting.WaffoEnabled = oldWaffo
		common.OptionMapRWMutex.Lock()
		common.OptionMap = oldOptions
		common.OptionMapRWMutex.Unlock()
	})
	require.NoError(t, updateOptionMap("StripePromotionCodesEnabled", "true"))
	require.True(t, setting.StripePromotionCodesEnabled)
	require.NoError(t, updateOptionMap("WaffoEnabled", "true"))
	require.True(t, setting.WaffoEnabled)
}
