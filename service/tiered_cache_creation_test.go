package service

import (
	"testing"

	"github.com/QuantumNous/new-api/common"

	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestTieredClaudeCacheWriteRemainderIsChargedAndChangesContextTier(t *testing.T) {
	const expr = `len <= 100000 ? tier("base", p * 1.0 + c * 5.0 + cr * 0.1 + cc * 1.25 + cc1h * 2.0) : tier("long", p * 2.0 + c * 10.0 + cr * 0.2 + cc * 2.5 + cc1h * 4.0)`
	usage := &dto.Usage{
		PromptTokens:                200,
		CompletionTokens:            20,
		UsageSemantic:               dto.BillingUsageSemanticAnthropic,
		ClaudeCacheCreation5mTokens: 250,
		ClaudeCacheCreation1hTokens: 300,
		PromptTokensDetails:         dto.InputTokenDetails{CachedTokens: 99000, CachedCreationTokens: 1000},
	}
	params := BuildTieredTokenParams(usage, true, billingexpr.UsedVars(expr))
	assert.Equal(t, float64(700), params.CC)
	assert.Equal(t, float64(300), params.CC1h)
	assert.Equal(t, float64(100200), params.Len)
	cost, trace, err := billingexpr.RunExpr(expr, params)
	require.NoError(t, err)
	assert.Equal(t, "long", trace.MatchedTier)
	assert.InDelta(t, float64(23350), cost, 1e-8)
}

func TestTieredOpenAIUsesOnlyValidatedLongCacheWriteDetails(t *testing.T) {
	const expr = `tier("base", p * 1.0 + cr * 0.1 + cc * 1.25 + cc12h * 2.5)`
	for _, tt := range []struct {
		name  string
		usage string
		short float64
		long  float64
		cost  float64
	}{
		{"chat", `{"prompt_tokens":1000,"prompt_tokens_details":{"cached_tokens":200,"cache_write_tokens":400,"cache_write_tokens_details":{"ttl_30m_tokens":100,"ttl_12h_tokens":300}}}`, 100, 300, 1295},
		{"responses", `{"input_tokens":1000,"input_tokens_details":{"cached_tokens":200,"cache_write_tokens":400,"cache_write_tokens_details":{"ttl_30m_tokens":0,"ttl_12h_tokens":400}}}`, 0, 400, 1420},
		{"missing short", `{"input_tokens":1000,"input_tokens_details":{"cached_tokens":200,"cache_write_tokens":400,"cache_write_tokens_details":{"ttl_12h_tokens":400}}}`, 400, 0, 920},
		{"invalid sum", `{"input_tokens":1000,"input_tokens_details":{"cached_tokens":200,"cache_write_tokens":400,"cache_write_tokens_details":{"ttl_30m_tokens":100,"ttl_12h_tokens":301}}}`, 400, 0, 920},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var usage dto.Usage
			require.NoError(t, common.UnmarshalJsonStr(tt.usage, &usage))
			billingUsage := dto.NewOpenAIResponsesBillingUsage(&usage)
			require.NotNil(t, billingUsage)
			normalized := usageFromOpenAIBillingUsage(billingUsage)
			params := BuildTieredTokenParams(normalized, false, billingexpr.UsedVars(expr))
			assert.Equal(t, float64(400), params.P)
			assert.Equal(t, float64(1000), params.Len)
			assert.Equal(t, tt.short, params.CC)
			assert.Equal(t, tt.long, params.CC12h)
			cost, _, err := billingexpr.RunExpr(expr, params)
			require.NoError(t, err)
			assert.InDelta(t, tt.cost, cost, 1e-8)
		})
	}
}
