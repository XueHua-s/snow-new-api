package router

import (
	"math"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func newTokenBalanceRouter(t *testing.T) (*gin.Engine, *gorm.DB, int) {
	t.Helper()
	require.NoError(t, i18n.Init())
	oldDB, oldLogDB := model.DB, model.LOG_DB
	t.Cleanup(func() { model.DB, model.LOG_DB = oldDB, oldLogDB })
	setupRelayRouterTestDB(t)
	db := model.DB

	oldQuotaPerUnit := common.QuotaPerUnit
	settings := operation_setting.GetGeneralSetting()
	oldSettings, oldRate := *settings, operation_setting.USDExchangeRate
	t.Cleanup(func() {
		common.QuotaPerUnit = oldQuotaPerUnit
		*settings, operation_setting.USDExchangeRate = oldSettings, oldRate
	})
	common.QuotaPerUnit = 200_000
	settings.QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD

	user := model.User{
		Username: "balance-user",
		Status:   common.UserStatusEnabled,
		Quota:    1_500_000,
	}
	require.NoError(t, db.Create(&user).Error)
	engine := gin.New()
	require.NoError(t, engine.SetTrustedProxies(nil))
	SetApiRouter(engine)

	return engine, db, user.Id
}

type tokenBalanceResponse struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
	Error   any    `json:"error"`
	Data    *struct {
		Remaining *float64 `json:"remaining"`
		Unit      string   `json:"unit"`
	} `json:"data"`
}

func TestTokenBalanceQuery(t *testing.T) {
	engine, db, userID := newTokenBalanceRouter(t)
	disabledUser := model.User{Username: "disabled-balance-user", AffCode: "off", Status: common.UserStatusDisabled}
	require.NoError(t, db.Create(&disabledUser).Error)
	require.NoError(t, db.Create(&model.Token{UserId: userID, UnlimitedQuota: true}).Error)

	ipAllowlist := "192.0.2.2"
	tests := []struct {
		name            string
		token           model.Token
		authorization   string
		remoteAddr      string
		status          int
		remaining       float64
		historyReadable bool
	}{
		{
			name:      "limited key reads its own quota",
			token:     model.Token{Key: "limited", RemainQuota: 250_000},
			status:    http.StatusOK,
			remaining: 1.25,
		},
		{
			name:      "unlimited key reads the wallet balance",
			token:     model.Token{Key: "unlimited", UnlimitedQuota: true, RemainQuota: 2_000_000},
			status:    http.StatusOK,
			remaining: 7.5,
		},
		{
			name:            "exhausted key can still read a zero balance",
			token:           model.Token{Key: "exhausted", Status: common.TokenStatusExhausted, RemainQuota: -1, UsedQuota: 71},
			status:          http.StatusOK,
			historyReadable: true,
		},
		{
			name:            "past expiry prevents access to the wallet",
			token:           model.Token{Key: "past", ExpiredTime: 1, UnlimitedQuota: true, UsedQuota: 41},
			status:          http.StatusUnauthorized,
			historyReadable: true,
		},
		{
			name:            "expired status prevents access to the wallet",
			token:           model.Token{Key: "expired", Status: common.TokenStatusExpired, UnlimitedQuota: true, UsedQuota: 60},
			status:          http.StatusUnauthorized,
			historyReadable: true,
		},
		{
			name:   "disabled key cannot read the wallet",
			token:  model.Token{Key: "disabled", Status: common.TokenStatusDisabled, UnlimitedQuota: true},
			status: http.StatusUnauthorized,
		},
		{
			name:   "unknown status cannot read the wallet",
			token:  model.Token{Key: "unsupported", Status: 99, UnlimitedQuota: true},
			status: http.StatusUnauthorized,
		},
		{
			name:   "disabled user cannot read the wallet",
			token:  model.Token{Key: "disableduser", UserId: disabledUser.Id, UnlimitedQuota: true},
			status: http.StatusForbidden,
		},
		{
			name:            "IP restriction forbids balance but permits historical usage",
			token:           model.Token{Key: "restricted", AllowIps: &ipAllowlist, UnlimitedQuota: true, UsedQuota: 91},
			remoteAddr:      "192.0.2.1:50000",
			status:          http.StatusForbidden,
			historyReadable: true,
		},
		{
			name:       "allowed IP can read the balance",
			token:      model.Token{Key: "allowlisted", AllowIps: &ipAllowlist, UnlimitedQuota: true},
			remoteAddr: "192.0.2.2:50000",
			status:     http.StatusOK,
			remaining:  7.5,
		},
		{
			name:          "unknown key cannot read a balance",
			authorization: "Bearer sk-unknown",
			status:        http.StatusUnauthorized,
		},
		{
			name:   "missing key cannot read a balance",
			status: http.StatusUnauthorized,
		},
		{
			name:          "empty decoded key cannot authenticate an invalid stored credential",
			authorization: "Bearer sk-",
			status:        http.StatusUnauthorized,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/api/usage/token/balance", nil)
			if tt.token.Key != "" {
				if tt.token.UserId == 0 {
					tt.token.UserId = userID
				}
				require.NoError(t, db.Create(&tt.token).Error)
				tt.authorization = "Bearer sk-" + tt.token.Key
			}
			if tt.authorization != "" {
				request.Header.Set("Authorization", tt.authorization)
			}
			if tt.remoteAddr != "" {
				request.RemoteAddr = tt.remoteAddr
			}
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)

			require.Equal(t, tt.status, recorder.Code, recorder.Body.String())
			var response tokenBalanceResponse
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
			assert.Nil(t, response.Error)
			assert.Contains(t, recorder.Header().Get("Cache-Control"), "no-store")
			if tt.status == http.StatusOK {
				require.True(t, response.Success)
				require.NotNil(t, response.Data)
				require.NotNil(t, response.Data.Remaining)
				assert.Equal(t, tt.remaining, *response.Data.Remaining)
				assert.Equal(t, "USD", response.Data.Unit)
			} else {
				assert.False(t, response.Success)
				assert.NotEmpty(t, response.Message)
				assert.Nil(t, response.Data)
			}

			if tt.historyReadable {
				history := request.Clone(request.Context())
				history.URL.Path = "/api/usage/token/"
				historyRecorder := httptest.NewRecorder()
				engine.ServeHTTP(historyRecorder, history)
				require.Equal(t, http.StatusOK, historyRecorder.Code, historyRecorder.Body.String())
				var usage struct {
					Code bool `json:"code"`
					Data struct {
						TotalUsed int `json:"total_used"`
					} `json:"data"`
				}
				require.NoError(t, common.Unmarshal(historyRecorder.Body.Bytes(), &usage))
				assert.True(t, usage.Code)
				assert.Equal(t, tt.token.UsedQuota, usage.Data.TotalUsed)
			}
		})
	}
}

func TestTokenBalanceDisplayUnits(t *testing.T) {
	engine, db, userID := newTokenBalanceRouter(t)
	token := model.Token{Key: "display", UserId: userID, RemainQuota: 250_000}
	require.NoError(t, db.Create(&token).Error)
	settings := operation_setting.GetGeneralSetting()
	settings.CustomCurrencySymbol = "credits"
	operation_setting.USDExchangeRate = 8
	tests := []struct {
		name      string
		display   string
		rate      float64
		remaining float64
		unit      string
	}{
		{name: "CNY", display: "CNY", remaining: 10, unit: "CNY"},
		{name: "tokens", display: "TOKENS", remaining: 250_000, unit: "TOKENS"},
		{name: "custom currency", display: "CUSTOM", rate: 2, remaining: 2.5, unit: "credits"},
		{name: "custom fallback", display: "CUSTOM", remaining: 1.25, unit: "credits"},
		{name: "infinite custom rate", display: "CUSTOM", rate: math.Inf(1)},
		{name: "unknown display type", display: "unrecognized"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			settings.QuotaDisplayType = tt.display
			settings.CustomCurrencyExchangeRate = tt.rate
			request := httptest.NewRequest(http.MethodGet, "/api/usage/token/balance", nil)
			request.Header.Set("Authorization", "Bearer sk-"+token.Key)
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)

			require.Equal(t, http.StatusOK, recorder.Code, recorder.Body.String())
			var response tokenBalanceResponse
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
			if tt.unit == "" {
				assert.False(t, response.Success)
				assert.NotEmpty(t, response.Message)
				assert.Nil(t, response.Data)
				return
			}
			require.True(t, response.Success, response.Message)
			require.NotNil(t, response.Data)
			require.NotNil(t, response.Data.Remaining)
			assert.Equal(t, tt.remaining, *response.Data.Remaining)
			assert.Equal(t, tt.unit, response.Data.Unit)
		})
	}
}
