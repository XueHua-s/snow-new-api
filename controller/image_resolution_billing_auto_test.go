package controller

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func testImageResolutionAutoSize(t *testing.T) {
	const prices = `{"billing-integration-image":{"fallback_price":0.015,"tiers":[{"width":1024,"height":1024,"price":0.01},{"width":1536,"height":1024,"price":0.02}]}}`
	square := imageBillingPNG(t, 1024, 1024)
	wide := imageBillingPNG(t, 1536, 1024)
	for _, tc := range []struct {
		name   string
		images []string
		charge int
	}{
		{"square", []string{square}, 2},
		{"wide", []string{wide}, 4},
		{"mixed", []string{square, wide}, 6},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := setupImageBillingHTTP(t)
			requireImagePriceSave(t, f.savePrices(prices), prices)
			count := len(tc.images)
			data := make([]map[string]string, 0, count)
			for _, image := range tc.images {
				data = append(data, map[string]string{"b64_json": image})
			}
			raw, err := common.Marshal(map[string]any{"data": data})
			require.NoError(t, err)
			channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, r *http.Request) {
				var request struct {
					Size string `json:"size"`
					N    int    `json:"n"`
				}
				if assert.NoError(t, common.DecodeJson(r.Body, &request)) {
					assert.Equal(t, "auto", request.Size)
					assert.Equal(t, count, request.N)
				}
				user, token, err := f.balances()
				if assert.NoError(t, err) {
					assert.Equal(t, imageWalletQuota-4*count, user.Quota)
					assert.Equal(t, imageTokenQuota-4*count, token.RemainQuota)
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write(raw)
			})
			body := fmt.Sprintf(`{"model":%q,"prompt":"an image","size":"auto","n":%d}`, imageBillingModel, count)
			response := f.request(http.MethodPost, imageBillingPath, "sk-"+f.token.Key, body)
			require.Equal(t, http.StatusOK, response.Code, response.Body.String())
			assert.Equal(t, string(raw), response.Body.String())
			entry := f.assertCharge(t, channel, imageWalletQuota, imageTokenQuota, tc.charge)
			settlement := requireImageSettlement(t, entry)
			assert.Equal(t, count, settlement.RequestedCount)
			assert.Equal(t, count, settlement.ActualCount)
		})
	}
}
