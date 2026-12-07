package controller

import (
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func testImageResolutionUnfundedOverreturn(t *testing.T) {
	const statusMapping = `{"403":200}`
	for _, tc := range []struct {
		name          string
		wallet, token int
		code          types.ErrorCode
	}{
		{"wallet", 125, imageTokenQuota, types.ErrorCodeInsufficientUserQuota},
		{"limited token", imageWalletQuota, 125, types.ErrorCodePreConsumeTokenQuotaFailed},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := setupImageBillingHTTP(t)
			requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
			require.NoError(t, model.DB.Model(f.user).Update("quota", tc.wallet).Error)
			require.NoError(t, model.DB.Model(f.token).Update("remain_quota", tc.token).Error)
			var calls atomic.Int32
			channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, _ *http.Request) {
				calls.Add(1)
				user, token, err := f.balances()
				if assert.NoError(t, err) {
					assert.Equal(t, tc.wallet-100, user.Quota)
					assert.Equal(t, tc.token-100, token.RemainQuota)
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = fmt.Fprint(w, `{"data":[{"url":"https://images.invalid/first"},{"url":"https://images.invalid/second"},{"url":"https://images.invalid/third"}]}`)
			})
			require.NoError(t, model.DB.Model(channel).Update("status_code_mapping", statusMapping).Error)
			response := f.generate(1)
			require.Equal(t, http.StatusForbidden, response.Code, response.Body.String())
			assert.Contains(t, response.Body.String(), fmt.Sprintf(`"code":%q`, tc.code))
			assert.NotContains(t, response.Body.String(), "https://images.invalid/")
			assert.EqualValues(t, 1, calls.Load())
			f.requireRefund(t, tc.wallet, tc.token)
			require.NoError(t, model.DB.First(channel, channel.Id).Error)
			assert.Zero(t, channel.UsedQuota)
		})
	}
	t.Run("upstream 403 uses channel mapping", func(t *testing.T) {
		f := setupImageBillingHTTP(t)
		requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
		channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_, _ = fmt.Fprint(w, `{"error":{"message":"upstream quota rejected","type":"new_api_error","code":"insufficient_user_quota"}}`)
		})
		require.NoError(t, model.DB.Model(channel).Update("status_code_mapping", statusMapping).Error)

		response := f.generate(1)
		require.Equal(t, http.StatusOK, response.Code, response.Body.String())
		assert.Contains(t, response.Body.String(), "upstream quota rejected")
		f.requireRefund(t, imageWalletQuota, imageTokenQuota)
	})
}

func testImageResolutionUnfundedRetry(t *testing.T) {
	f := setupImageBillingHTTP(t)
	common.RetryTimes = 1
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	const wallet = 150
	require.NoError(t, model.DB.Model(f.user).Update("quota", wallet).Error)
	groupRatios := ratio_setting.GroupRatio2JSONString()
	usableGroups := setting.UserUsableGroups2JSONString()
	t.Cleanup(func() {
		require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(groupRatios))
		require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(usableGroups))
	})
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":2,"vip":4}`))
	require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"auto":"Auto","default":"Default","vip":"VIP"}`))
	require.NoError(t, model.DB.Model(f.token).Updates(map[string]any{
		"group": "auto", "auto_groups": `["default","vip"]`, "cross_group_retry": true,
	}).Error)

	var defaultCalls, vipCalls atomic.Int32
	failDefault := func(w http.ResponseWriter, _ *http.Request) {
		defaultCalls.Add(1)
		user, token, err := f.balances()
		if assert.NoError(t, err) {
			assert.Equal(t, wallet-100, user.Quota)
			assert.Equal(t, imageTokenQuota-100, token.RemainQuota)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadGateway)
		_, _ = fmt.Fprint(w, `{"error":{"message":"retryable upstream failure","type":"server_error"}}`)
	}
	initial := f.addUpstream(t, 10, nil, failDefault)
	second := f.addUpstream(t, 0, nil, failDefault)
	vip := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, _ *http.Request) {
		vipCalls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, `{"data":[{"url":"https://images.invalid/retry"}]}`)
	})
	require.NoError(t, model.DB.Model(vip).Update("group", "vip").Error)
	vip.Group = "vip"
	require.NoError(t, vip.UpdateAbilities(nil))

	response := f.generate(1)
	require.Equal(t, http.StatusForbidden, response.Code, response.Body.String())
	assert.Contains(t, response.Body.String(), fmt.Sprintf(`"code":%q`, types.ErrorCodeInsufficientUserQuota))
	assert.EqualValues(t, 2, defaultCalls.Load())
	assert.Zero(t, vipCalls.Load())
	f.requireRefund(t, wallet, imageTokenQuota)
	for _, channel := range []*model.Channel{initial, second, vip} {
		require.NoError(t, model.DB.First(channel, channel.Id).Error)
		assert.Zero(t, channel.UsedQuota)
	}
}
