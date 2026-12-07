package controller

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/config"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	imageBillingModel = "billing-integration-image"
	imageBillingPath  = "/v1/images/generations"
	imagePriceOption  = billing_setting.ImageResolutionPricesOptionKey
	imagePrices       = `{"billing-integration-image":{"fallback_price":0.25,"tiers":[{"width":16,"height":8,"price":0.125},{"width":8,"height":16,"price":0.375},{"width":32,"height":32,"price":0.5}]}}`
	// Both starting balances exceed the ordinary billing trust threshold.
	imageWalletQuota = 2000
	imageTokenQuota  = 1900
)

// A child process isolates startup globals and the relay HTTP client from the
// rest of the controller suite, following the controller retry test fixture.
func TestImageResolutionBillingHTTP(t *testing.T) {
	const childKey = "IMAGE_RESOLUTION_BILLING_HTTP_CHILD"
	if os.Getenv(childKey) != "1" {
		child := exec.Command(os.Args[0], "-test.run=^TestImageResolutionBillingHTTP$", "-test.timeout=45s")
		child.Env = append(os.Environ(), childKey+"=1", "TEST_RESPONSES_SQL_DSN=", "TEST_RESPONSES_LOG_SQL_DSN=")
		output, err := child.CombinedOutput()
		require.NoError(t, err, "%s", output)
		return
	}

	gin.SetMode(gin.TestMode)
	common.LogConsumeEnabled = true
	common.BatchUpdateEnabled = false
	common.QuotaPerUnit = 100
	common.RelayTimeout = 5
	common.QuotaRemindThreshold = 0
	constant.CountToken = false
	constant.ErrorLogEnabled = false
	constant.MaxRequestBodyMB = 128
	service.InitHttpClient()
	require.NoError(t, config.GlobalConfig.LoadFromDB(map[string]string{"perf_metrics_setting.enabled": "false"}))
	require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":2}`))
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"billing-integration-image":0.0625}`))

	t.Run("auto size bills actual output resolution", testImageResolutionAutoSize)
	t.Run("actual dimensions mixed fallback and snapshot", testImageResolutionActualSettlement)
	t.Run("Sub2API settles exact image dimensions", testImageResolutionSub2API)
	t.Run("insufficient funds stop before upstream", testImageResolutionInsufficientQuota)
	t.Run("concurrent reservations cannot overspend", testImageResolutionConcurrentReservation)
	t.Run("empty result settles at zero", testImageResolutionEmptyResult)
	t.Run("extra returned images increase settlement", testImageResolutionOverreturn)
	t.Run("extra returned images require supplemental quota", testImageResolutionUnfundedOverreturn)
	t.Run("failed response releases reservation", testImageResolutionFailureRefund)
	t.Run("retry reserves final overridden count", testImageResolutionRetry)
	t.Run("auto-group retry requires supplemental quota before upstream", testImageResolutionUnfundedRetry)
	t.Run("disabled uses legacy fixed price", testImageResolutionDisabled)
}

type imageBillingHTTPFixture struct {
	engine *gin.Engine
	user   *model.User
	token  *model.Token
}

func setupImageBillingHTTP(t *testing.T) *imageBillingHTTPFixture {
	t.Helper()
	common.RetryTimes = 0
	common.OptionMap = make(map[string]string)
	user, token := setupResponsesWSRequestTest(t)
	require.NoError(t, model.DB.AutoMigrate(&model.Option{}, &model.Channel{}, &model.Ability{}, &model.Log{}))
	user.SetAccessToken("image-billing-admin-test-key")
	require.NoError(t, model.DB.Model(user).Updates(map[string]any{
		"quota": imageWalletQuota, "role": common.RoleRootUser, "access_token": user.GetAccessToken(),
		"setting": `{"billing_preference":"wallet_only"}`,
	}).Error)
	require.NoError(t, model.DB.Model(token).Update("remain_quota", imageTokenQuota).Error)

	engine := gin.New()
	require.NoError(t, engine.SetTrustedProxies(nil))
	engine.Use(middleware.RequestId(), func(c *gin.Context) {
		defer common.CleanupBodyStorage(c)
		c.Next()
	})
	engine.PUT("/api/option/", middleware.RootAuth(), UpdateOption)
	engine.POST(imageBillingPath, middleware.TokenAuth(), middleware.Distribute(), func(c *gin.Context) {
		Relay(c, types.RelayFormatOpenAIImage)
	})
	return &imageBillingHTTPFixture{engine: engine, user: user, token: token}
}

func (f *imageBillingHTTPFixture) savePrices(prices string) *httptest.ResponseRecorder {
	body := fmt.Sprintf(`{"key":%s,"value":%s}`, strconv.Quote(imagePriceOption), strconv.Quote(prices))
	return f.request(http.MethodPut, "/api/option/", f.user.GetAccessToken(), body)
}

func (f *imageBillingHTTPFixture) generate(count int) *httptest.ResponseRecorder {
	body := fmt.Sprintf(`{"model":%q,"prompt":"an image","size":"1024x1024","n":%d}`, imageBillingModel, count)
	return f.request(http.MethodPost, imageBillingPath, "sk-"+f.token.Key, body)
}

func (f *imageBillingHTTPFixture) request(method, path, bearer, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer "+bearer)
	response := httptest.NewRecorder()
	f.engine.ServeHTTP(response, request)
	return response
}

func (f *imageBillingHTTPFixture) addUpstream(t *testing.T, priority int64, override *string, handler http.HandlerFunc) *model.Channel {
	t.Helper()
	return f.addUpstreamChannel(t, constant.ChannelTypeOpenAI, priority, override, handler)
}

func (f *imageBillingHTTPFixture) addUpstreamChannel(t *testing.T, channelType int, priority int64, override *string, handler http.HandlerFunc) *model.Channel {
	t.Helper()
	upstream := httptest.NewServer(handler)
	t.Cleanup(upstream.Close)
	channel := &model.Channel{
		Name: t.Name(), Type: channelType, Key: "synthetic-upstream-key", BaseURL: &upstream.URL,
		Status: common.ChannelStatusEnabled, Models: imageBillingModel, Group: "default", Priority: &priority,
		ParamOverride: override, AutoBan: common.GetPointer(0),
	}
	require.NoError(t, model.DB.Create(channel).Error)
	require.NoError(t, channel.AddAbilities(nil))
	return channel
}

func requireImagePriceSave(t *testing.T, response *httptest.ResponseRecorder, prices string) {
	t.Helper()
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	var payload struct {
		Success bool `json:"success"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	require.True(t, payload.Success, response.Body.String())
	var option model.Option
	require.NoError(t, model.DB.First(&option, &model.Option{Key: imagePriceOption}).Error)
	assert.Equal(t, prices, option.Value)
}

func imageBillingPNG(t *testing.T, width, height int) string {
	t.Helper()
	var data bytes.Buffer
	require.NoError(t, png.Encode(&data, image.NewRGBA(image.Rect(0, 0, width, height))))
	return base64.StdEncoding.EncodeToString(data.Bytes())
}

func (f *imageBillingHTTPFixture) balances() (model.User, model.Token, error) {
	var user model.User
	var token model.Token
	if err := model.DB.First(&user, f.user.Id).Error; err != nil {
		return user, token, err
	}
	err := model.DB.First(&token, f.token.Id).Error
	return user, token, err
}

func (f *imageBillingHTTPFixture) assertCharge(t *testing.T, channel *model.Channel, wallet, tokenBalance, charge int) model.Log {
	t.Helper()
	user, token, err := f.balances()
	require.NoError(t, err)
	assert.Equal(t, wallet-charge, user.Quota)
	assert.Equal(t, charge, user.UsedQuota)
	assert.Equal(t, 1, user.RequestCount)
	assert.Equal(t, tokenBalance-charge, token.RemainQuota)
	assert.Equal(t, charge, token.UsedQuota)
	var chargedChannel model.Channel
	require.NoError(t, model.DB.First(&chargedChannel, channel.Id).Error)
	assert.EqualValues(t, charge, chargedChannel.UsedQuota)

	logs := f.consumeLogs(t)
	require.Len(t, logs, 1)
	entry := logs[0]
	assert.Equal(t, charge, entry.Quota)
	assert.Equal(t, f.token.Id, entry.TokenId)
	assert.Equal(t, channel.Id, entry.ChannelId)
	assert.Equal(t, "default", entry.Group)
	assert.Equal(t, imageBillingModel, entry.ModelName)
	return entry
}

func (f *imageBillingHTTPFixture) consumeLogs(t *testing.T) []model.Log {
	t.Helper()
	var logs []model.Log
	require.NoError(t, model.LOG_DB.Where("user_id = ? AND type = ?", f.user.Id, model.LogTypeConsume).Find(&logs).Error)
	return logs
}

func (f *imageBillingHTTPFixture) requireRefund(t *testing.T, wallet, tokenBalance int) {
	t.Helper()
	// Final-failure refunds are asynchronous. Wait for the resulting balances.
	require.EventuallyWithT(t, func(collect *assert.CollectT) {
		user, token, err := f.balances()
		if assert.NoError(collect, err) {
			assert.Equal(collect, wallet, user.Quota)
			assert.Zero(collect, user.UsedQuota)
			assert.Zero(collect, user.RequestCount)
			assert.Equal(collect, tokenBalance, token.RemainQuota)
			assert.Zero(collect, token.UsedQuota)
		}
	}, 3*time.Second, 10*time.Millisecond)
	assert.Empty(t, f.consumeLogs(t))
}

func testImageResolutionSub2API(t *testing.T) {
	f := setupImageBillingHTTP(t)
	requireImagePriceSave(t, f.savePrices(imagePrices), imagePrices)
	raw := fmt.Sprintf("{\n  \"data\": [{\"b64_json\":%q}]\n}\n", imageBillingPNG(t, 16, 8))
	channel := f.addUpstreamChannel(t, constant.ChannelTypeSub2API, 0, nil, func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, imageBillingPath, r.URL.Path)
		assertImageUpstreamReservation(t, f, r, 1, 100)
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, raw)
	})
	response := f.generate(1)
	require.Equal(t, http.StatusOK, response.Code, response.Body.String())
	assert.Equal(t, raw, response.Body.String())
	entry := f.assertCharge(t, channel, imageWalletQuota, imageTokenQuota, 25)
	assert.Equal(t, imageSettlementLog{
		RequestedCount: 1,
		ActualCount:    1,
		Images:         []imageChargeLog{{Width: 16, Height: 8, UnitPrice: .125}},
	}, requireImageSettlement(t, entry))
}
