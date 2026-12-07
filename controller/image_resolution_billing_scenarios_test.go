package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func testImageResolutionActualSettlement(t *testing.T) {
	f := setupImageBillingHTTP(t)
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	const newPrices = `{"billing-integration-image":{"fallback_price":9,"tiers":[]}}`
	const imageURL = "https://images.invalid/private-image?signature=secret"
	wide := imageBillingPNG(t, 16, 8)
	tall := imageBillingPNG(t, 8, 16)
	untiered := imageBillingPNG(t, 13, 11)
	raw := fmt.Sprintf("{\n  \"data\": [{\"b64_json\":%q},{\"b64_json\":%q},{\"url\":%q},{\"b64_json\":%q}], \"extra\":true\n}\n", wide, tall, imageURL, untiered)
	priceUpdates := make(chan *httptest.ResponseRecorder, 1)
	secretFixture := "synthetic-token-not-a-credential"
	override := common.GetPointer(`{"operations":[{"path":"prompt","mode":"set","value":"https://images.invalid/path?token=` + secretFixture + `"}]}`)
	upstream := f.addUpstream(t, 0, override, func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, imageBillingPath, r.URL.Path)
		assertImageUpstreamReservation(t, f, r, 4, 400)
		priceUpdates <- f.savePrices(newPrices)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, raw)
	})
	response := f.generate(4)
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	assert.Equal(t, raw, response.Body.String())
	select {
	case priceUpdate := <-priceUpdates:
		requireImagePriceSave(t, priceUpdate, newPrices)
	default:
		t.Fatal("upstream did not update image prices")
	}
	entry := f.assertCharge(t, upstream, imageWalletQuota, imageTokenQuota, 200)
	assert.NotContains(t, entry.Other, imageURL)
	assert.NotContains(t, entry.Other, secretFixture)
	assert.NotContains(t, entry.Other, "\"po\"")
	assert.NotContains(t, entry.Other, wide)
	assert.NotContains(t, entry.Other, tall)
	assert.NotContains(t, entry.Other, untiered)
	assert.Equal(t, imageSettlementLog{
		RequestedCount: 4, ActualCount: 4,
		Images: []imageChargeLog{
			{Width: 16, Height: 8, UnitPrice: .125},
			{Width: 8, Height: 16, UnitPrice: .375},
			{UnitPrice: .25, FallbackReason: "url_only"},
			{Width: 13, Height: 11, UnitPrice: .25, FallbackReason: "unpriced_resolution"},
		},
	}, requireImageSettlement(t, entry))
}

func testImageResolutionConcurrentReservation(t *testing.T) {
	f := setupImageBillingHTTP(t)
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	require.NoError(t, model.DB.Model(f.user).Update("quota", 100).Error)
	// Leave one unit during the reservation so both requests can authenticate.
	require.NoError(t, model.DB.Model(f.token).Update("remain_quota", 101).Error)
	var calls atomic.Int32
	channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, `{"data":[{"url":"https://images.invalid/concurrent"}]}`)
	})
	responses := make(chan *httptest.ResponseRecorder, 2)
	var group sync.WaitGroup
	for range 2 {
		group.Add(1)
		go func() {
			defer group.Done()
			responses <- f.generate(1)
		}()
	}
	group.Wait()
	close(responses)
	var success, forbidden int
	for response := range responses {
		switch response.Code {
		case http.StatusOK:
			success++
		case http.StatusForbidden:
			forbidden++
		default:
			t.Fatalf("unexpected concurrent response: %d %s", response.Code, response.Body.String())
		}
	}
	assert.Equal(t, 1, success)
	assert.Equal(t, 1, forbidden)
	assert.EqualValues(t, 1, calls.Load())
	user, token, err := f.balances()
	require.NoError(t, err)
	assert.Equal(t, 50, user.Quota)
	assert.Equal(t, 50, user.UsedQuota)
	assert.Equal(t, 51, token.RemainQuota)
	assert.Equal(t, 50, token.UsedQuota)
	require.NoError(t, model.DB.First(channel, channel.Id).Error)
	assert.EqualValues(t, 50, channel.UsedQuota)
}

func testImageResolutionInsufficientQuota(t *testing.T) {
	for _, tc := range []struct {
		name      string
		wallet    int
		token     int
		errorCode types.ErrorCode
	}{
		{"wallet", 299, imageTokenQuota, types.ErrorCodeInsufficientUserQuota},
		{"token", imageWalletQuota, 299, types.ErrorCodePreConsumeTokenQuotaFailed},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := setupImageBillingHTTP(t)
			requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
			require.NoError(t, model.DB.Model(f.user).Update("quota", tc.wallet).Error)
			require.NoError(t, model.DB.Model(f.token).Update("remain_quota", tc.token).Error)
			var calls atomic.Int32
			channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, _ *http.Request) {
				calls.Add(1)
				w.WriteHeader(http.StatusInternalServerError)
			})
			response := f.generate(3)
			require.Equal(t, http.StatusForbidden, response.Code, response.Body.String())
			assert.Contains(t, response.Body.String(), string(tc.errorCode))
			assert.Zero(t, calls.Load())
			f.requireRefund(t, tc.wallet, tc.token)
			require.NoError(t, model.DB.First(channel, channel.Id).Error)
			assert.Zero(t, channel.UsedQuota)
		})
	}
}

func testImageResolutionEmptyResult(t *testing.T) {
	f := setupImageBillingHTTP(t)
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	const raw = `{"data":[]}`
	channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, r *http.Request) {
		assertImageUpstreamReservation(t, f, r, 2, 200)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, raw)
	})
	response := f.generate(2)
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	assert.Equal(t, raw, response.Body.String())
	entry := f.assertCharge(t, channel, imageWalletQuota, imageTokenQuota, 0)
	assert.Equal(t, imageSettlementLog{RequestedCount: 2}, requireImageSettlement(t, entry))
}

func testImageResolutionOverreturn(t *testing.T) {
	f := setupImageBillingHTTP(t)
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	const raw = `{"data":[{"url":"https://images.invalid/first"},{"url":"https://images.invalid/second"},{"url":"https://images.invalid/third"}]}`
	channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, r *http.Request) {
		assertImageUpstreamReservation(t, f, r, 1, 100)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, raw)
	})
	response := f.generate(1)
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	assert.Equal(t, raw, response.Body.String())
	entry := f.assertCharge(t, channel, imageWalletQuota, imageTokenQuota, 150)
	assert.Equal(t, imageSettlementLog{
		RequestedCount: 1, ActualCount: 3,
		Images: []imageChargeLog{
			{UnitPrice: .25, FallbackReason: "url_only"},
			{UnitPrice: .25, FallbackReason: "url_only"},
			{UnitPrice: .25, FallbackReason: "url_only"},
		},
	}, requireImageSettlement(t, entry))
}

func testImageResolutionFailureRefund(t *testing.T) {
	for _, tc := range []struct {
		name           string
		upstreamStatus int
		body           string
	}{
		{"invalid image data shape", http.StatusOK, `{"data":{},"extra":"unsettled upstream body"}`},
		{"upstream error", http.StatusBadGateway, `{"error":{"message":"upstream failure","type":"server_error"}}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := setupImageBillingHTTP(t)
			requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
			channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, r *http.Request) {
				assertImageUpstreamReservation(t, f, r, 2, 200)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.upstreamStatus)
				_, _ = fmt.Fprint(w, tc.body)
			})
			response := f.generate(2)
			require.Equal(t, http.StatusBadGateway, response.Code, response.Body.String())
			assert.NotContains(t, response.Body.String(), "unsettled upstream body")
			f.requireRefund(t, imageWalletQuota, imageTokenQuota)
			require.NoError(t, model.DB.First(channel, channel.Id).Error)
			assert.Zero(t, channel.UsedQuota)
		})
	}
}

func testImageResolutionRetry(t *testing.T) {
	f := setupImageBillingHTTP(t)
	common.RetryTimes = 1
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	var initialCalls, retryCalls atomic.Int32
	initial := f.addUpstream(t, 10, nil, func(w http.ResponseWriter, r *http.Request) {
		initialCalls.Add(1)
		assertImageUpstreamReservation(t, f, r, 1, 100)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadGateway)
		_, _ = fmt.Fprint(w, `{"error":{"message":"retryable upstream failure","type":"server_error"}}`)
	})
	const raw = `{"data":[{"b64_json":"invalid base64"},{"url":"https://images.invalid/second"}]}`
	retried := f.addUpstream(t, 0, common.GetPointer(`{"n":2}`), func(w http.ResponseWriter, r *http.Request) {
		retryCalls.Add(1)
		assertImageUpstreamReservation(t, f, r, 2, 200)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, raw)
	})
	response := f.generate(1)
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	assert.Equal(t, raw, response.Body.String())
	assert.EqualValues(t, 1, initialCalls.Load())
	assert.EqualValues(t, 1, retryCalls.Load())
	require.NoError(t, model.DB.First(initial, initial.Id).Error)
	assert.Zero(t, initial.UsedQuota)
	entry := f.assertCharge(t, retried, imageWalletQuota, imageTokenQuota, 100)
	settlement := requireImageSettlement(t, entry)
	assert.Equal(t, 2, settlement.RequestedCount)
	assert.Equal(t, []imageChargeLog{
		{UnitPrice: .25, FallbackReason: "unreadable_dimensions"},
		{UnitPrice: .25, FallbackReason: "url_only"},
	}, settlement.Images)
}

func testImageResolutionDisabled(t *testing.T) {
	f := setupImageBillingHTTP(t)
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	requireImagePriceSave(t, f.savePrices(`{}`), `{}`)
	const raw = `{"data":[{"url":"https://images.invalid/image"}]}`
	channel := f.addUpstream(t, 0, nil, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, raw)
	})
	response := f.generate(1)
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	assert.Equal(t, raw, response.Body.String())
	entry := f.assertCharge(t, channel, imageWalletQuota, imageTokenQuota, 13)
	assert.NotContains(t, entry.Other, `"image_resolution"`)
}

func assertImageUpstreamReservation(t *testing.T, f *imageBillingHTTPFixture, r *http.Request, count, quota int) {
	t.Helper()
	var request struct {
		Count int `json:"n"`
	}
	if assert.NoError(t, common.DecodeJson(r.Body, &request)) {
		assert.Equal(t, count, request.Count)
	}
	user, token, err := f.balances()
	if assert.NoError(t, err) {
		assert.Equal(t, imageWalletQuota-quota, user.Quota)
		assert.Equal(t, imageTokenQuota-quota, token.RemainQuota)
	}
}

// Decode the public log payload independently of its service implementation.
type imageSettlementLog struct {
	RequestedCount int              `json:"requested_count"`
	ActualCount    int              `json:"actual_count"`
	Images         []imageChargeLog `json:"images"`
}

type imageChargeLog struct {
	Width          int     `json:"width"`
	Height         int     `json:"height"`
	UnitPrice      float64 `json:"unit_price"`
	FallbackReason string  `json:"fallback_reason"`
}

func requireImageSettlement(t *testing.T, entry model.Log) imageSettlementLog {
	t.Helper()
	var other struct {
		Mode       string             `json:"billing_mode"`
		GroupRatio float64            `json:"group_ratio"`
		Settlement imageSettlementLog `json:"image_resolution"`
	}
	require.NoError(t, common.UnmarshalJsonStr(entry.Other, &other))
	assert.Equal(t, "image_resolution", other.Mode)
	assert.Equal(t, 2., other.GroupRatio)
	return other.Settlement
}
