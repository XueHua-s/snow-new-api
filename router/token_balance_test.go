package router

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestTokenBalanceQuery(t *testing.T) {
	gin.SetMode(gin.TestMode)
	require.NoError(t, i18n.Init())

	db, err := gorm.Open(sqlite.Open("file:token_balance_test?mode=memory&cache=shared"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.Token{}))

	oldDB, oldRedis, oldQuotaPerUnit := model.DB, common.RedisEnabled, common.QuotaPerUnit
	settings := operation_setting.GetGeneralSetting()
	oldDisplayType := settings.QuotaDisplayType
	t.Cleanup(func() {
		model.DB, common.RedisEnabled, common.QuotaPerUnit = oldDB, oldRedis, oldQuotaPerUnit
		settings.QuotaDisplayType = oldDisplayType
	})
	model.DB, common.RedisEnabled, common.QuotaPerUnit = db, false, 200_000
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

	ipAllowlist := "192.0.2.2"
	tests := []struct {
		name      string
		token     *model.Token
		status    int
		remaining float64
	}{
		{
			name:      "limited key reads its own quota",
			token:     &model.Token{Key: "limited", RemainQuota: 250_000},
			status:    http.StatusOK,
			remaining: 1.25,
		},
		{
			name:      "unlimited key reads the wallet balance",
			token:     &model.Token{Key: "unlimited", UnlimitedQuota: true},
			status:    http.StatusOK,
			remaining: 7.5,
		},
		{
			name:   "exhausted key can still read a zero balance",
			token:  &model.Token{Key: "exhausted", Status: common.TokenStatusExhausted, RemainQuota: -1},
			status: http.StatusOK,
		},
		{
			name:   "expired key cannot read the wallet",
			token:  &model.Token{Key: "expired", ExpiredTime: 1, UnlimitedQuota: true},
			status: http.StatusUnauthorized,
		},
		{
			name:   "IP-restricted key cannot read the wallet from another address",
			token:  &model.Token{Key: "restricted", AllowIps: &ipAllowlist, UnlimitedQuota: true},
			status: http.StatusForbidden,
		},
		{
			name:   "unknown key cannot read a balance",
			status: http.StatusUnauthorized,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			key := "unknown"
			if tt.token != nil {
				tt.token.UserId = user.Id
				require.NoError(t, db.Create(tt.token).Error)
				key = tt.token.Key
			}
			request := httptest.NewRequest(http.MethodGet, "/api/usage/token/balance", nil)
			request.Header.Set("Authorization", "Bearer sk-"+key)
			recorder := httptest.NewRecorder()
			engine.ServeHTTP(recorder, request)

			require.Equal(t, tt.status, recorder.Code, recorder.Body.String())
			if tt.status != http.StatusOK {
				assert.NotContains(t, recorder.Body.String(), "remaining")
				return
			}
			var response struct {
				Success bool `json:"success"`
				Data    *struct {
					Remaining *float64 `json:"remaining"`
					Unit      string   `json:"unit"`
				} `json:"data"`
			}
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
			require.True(t, response.Success)
			require.NotNil(t, response.Data)
			require.NotNil(t, response.Data.Remaining)
			assert.Equal(t, tt.remaining, *response.Data.Remaining)
			assert.Equal(t, "USD", response.Data.Unit)
			assert.Contains(t, recorder.Header().Get("Cache-Control"), "no-store")
		})
	}
}
