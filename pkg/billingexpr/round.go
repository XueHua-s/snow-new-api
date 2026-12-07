package billingexpr

import (
	"math"

	"github.com/QuantumNous/new-api/common"
)

// QuotaRound converts a float64 quota value to int using half-away-from-zero
// rounding with int32 saturation. Every tiered billing path (pre-consume,
// settlement, breakdown validation, log fields) MUST use this function to
// avoid +-1 discrepancies.
//
// It delegates to common.QuotaRound so all quota rounding/conversion shares
// one saturation + logging policy (see common/quota_math.go).
func QuotaRound(f float64) int {
	return common.QuotaRound(f)
}

// QuotaRoundStrict rejects an unrepresentable pre-consume estimate.
func QuotaRoundStrict(f float64) (int, error) {
	return common.QuotaRoundStrict(f)
}

// RoundQuota applies the rounding policy frozen with the price. Group prices
// may round upward so the integer debit never falls below the quoted amount.
func (snap *BillingSnapshot) RoundQuota(quota float64) (int, *common.QuotaClamp) {
	if snap.RoundUpQuota {
		return common.QuotaFromFloatChecked(math.Ceil(quota))
	}
	return common.QuotaRoundChecked(quota)
}
