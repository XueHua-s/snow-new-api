package helper

import (
	"net/http/httptest"
	"testing"

	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGroupSpecificPriceDoesNotChangeGlobalPriceOnFallback(t *testing.T) {
	const model = "gpt-4o"
	savedRatios := ratio_setting.ModelRatio2JSONString()
	require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(`{"gpt-4o":2}`))
	t.Cleanup(func() {
		require.NoError(t, ratio_setting.UpdateModelRatioByJSONString(savedRatios))
	})
	const defaultPrice = `tier("base", p * 9.0 + c * 8.0)`
	require.NoError(t, billing_setting.LoadGroupExprConfig(`{"default":{"gpt-4o":"tier(\"base\", p * 9.0 + c * 8.0)"}}`))
	t.Cleanup(func() {
		require.NoError(t, billing_setting.LoadGroupExprConfig("{}"))
	})
	ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
	ctx.Request = httptest.NewRequest("POST", "/v1/chat/completions", nil)
	meta := &types.TokenCountMeta{MaxTokens: 100}
	info := &relaycommon.RelayInfo{OriginModelName: model, UsingGroup: "default"}

	_, err := ModelPriceHelper(ctx, info, 1000, meta)
	require.NoError(t, err)
	require.NotNil(t, info.TieredBillingSnapshot)
	assert.Equal(t, defaultPrice, info.TieredBillingSnapshot.ExprString)

	require.NoError(t, billing_setting.LoadGroupExprConfig("{}"))
	ctx.Set("auto_group", "vip")
	fallback, err := ModelPriceHelper(ctx, info, 1000, meta)
	require.NoError(t, err)
	require.Nil(t, info.TieredBillingSnapshot)
	baseline := &relaycommon.RelayInfo{OriginModelName: model, UsingGroup: "vip"}
	price, err := ModelPriceHelper(ctx, baseline, 1000, meta)
	require.NoError(t, err)
	assert.Equal(t, price, fallback)

	ctx.Set("auto_group", "default")
	_, err = ModelPriceHelper(ctx, info, 1000, meta)
	require.NoError(t, err)
	require.NotNil(t, info.TieredBillingSnapshot)
	assert.Equal(t, defaultPrice, info.TieredBillingSnapshot.ExprString)
}
