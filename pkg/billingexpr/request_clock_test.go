package billingexpr

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRequestClockKeepsBillingTierAtArrival(t *testing.T) {
	const price = `request_weekday("Asia/Shanghai") >= 1 && request_weekday("Asia/Shanghai") <= 5 && ((request_hour("Asia/Shanghai") >= 9 && request_hour("Asia/Shanghai") < 12) || (request_hour("Asia/Shanghai") >= 14 && request_hour("Asia/Shanghai") < 18)) ? tier("peak", p * 2.0) : tier("base", p * 1.0)`
	for _, tt := range []struct {
		arrived string
		want    string
		price   float64
	}{
		{"2026-12-07T00:59:59Z", "base", 100},
		{"2026-12-07T01:00:00Z", "peak", 200},
		{"2026-12-07T03:59:59Z", "peak", 200},
		{"2026-12-07T04:00:00Z", "base", 100},
		{"2026-12-07T06:00:00Z", "peak", 200},
		{"2026-12-07T10:00:00Z", "base", 100},
		{"2026-12-06T01:00:00Z", "base", 100},
	} {
		t.Run(tt.arrived, func(t *testing.T) {
			at, err := time.Parse(time.RFC3339, tt.arrived)
			require.NoError(t, err)
			request := RequestInput{PricingAt: at}
			params := TokenParams{P: 100}
			cost, trace, err := RunExprWithRequest(price, params, request)
			require.NoError(t, err)
			assert.Equal(t, tt.want, trace.MatchedTier)
			assert.Equal(t, tt.price, cost)
			cost, trace, err = RunExprByHashWithRequest(price, ExprHashString(price), params, request)
			require.NoError(t, err)
			assert.Equal(t, tt.want, trace.MatchedTier)
			assert.Equal(t, tt.price, cost)
		})
	}
}
