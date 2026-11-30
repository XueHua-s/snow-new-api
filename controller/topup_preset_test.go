package controller

import (
	"testing"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

func TestIsPresetTopUpAmount(t *testing.T) {
	original := operation_setting.GetPaymentSetting().AmountOptions
	defer func() {
		operation_setting.GetPaymentSetting().AmountOptions = original
	}()

	operation_setting.GetPaymentSetting().AmountOptions = []int{15, 30, 60}
	for _, amount := range []int64{15, 30, 60} {
		if !isPresetTopUpAmount(amount) {
			t.Fatalf("preset %d should be accepted", amount)
		}
	}
	for _, amount := range []int64{1, 16, 59, 61, 6000} {
		if isPresetTopUpAmount(amount) {
			t.Fatalf("non-preset %d should be rejected", amount)
		}
	}

	operation_setting.GetPaymentSetting().AmountOptions = nil
	if !isPresetTopUpAmount(16) {
		t.Fatal("empty preset list should keep accepting arbitrary amounts")
	}
}
