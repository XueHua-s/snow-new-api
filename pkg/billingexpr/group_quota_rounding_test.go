package billingexpr

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestGroupPriceRoundsSmallDebitUp(t *testing.T) {
	const expression = `tier("base", p * 0.1)`
	snapshot := &BillingSnapshot{
		ExprString:   expression,
		ExprHash:     ExprHashString(expression),
		GroupRatio:   1,
		QuotaPerUnit: 500_000,
		RoundUpQuota: true,
	}
	charge, err := ComputeTieredQuota(snapshot, TokenParams{P: 1})
	require.NoError(t, err)
	require.Equal(t, 1, charge.ActualQuotaAfterGroup)

	snapshot.RoundUpQuota = false
	charge, err = ComputeTieredQuota(snapshot, TokenParams{P: 1})
	require.NoError(t, err)
	require.Zero(t, charge.ActualQuotaAfterGroup)
}
