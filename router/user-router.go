package router

import (
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/gin-gonic/gin"
)

func registerUserRoutes(apiRouter *gin.RouterGroup, anonymousRequestBodyLimit gin.HandlerFunc) {
	userRoute := apiRouter.Group("/user")
	{
		userRoute.POST("/auth/refresh", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.RefreshAuth)
		userRoute.POST("/auth/logout", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.AuthLogout)
		userRoute.POST("/register", middleware.CriticalRateLimit(), anonymousRequestBodyLimit, middleware.TurnstileCheck(), controller.Register)
		userRoute.POST("/login", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, middleware.TurnstileCheck(), controller.Login)
		userRoute.POST("/login/2fa", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.Verify2FALogin)
		userRoute.POST("/passkey/login/begin", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginBegin)
		userRoute.POST("/passkey/login/finish", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginFinish)
		//userRoute.POST("/tokenlog", middleware.CriticalRateLimit(), controller.TokenLog)
		userRoute.POST("/epay/notify", anonymousRequestBodyLimit, controller.EpayNotify)
		userRoute.GET("/epay/notify", controller.EpayNotify)
		userRoute.GET("/groups", controller.GetUserGroups)

		selfRoute := userRoute.Group("/")
		selfRoute.Use(middleware.UserAuth())
		{
			selfRoute.GET("/sessions", middleware.DisableCache(), controller.GetLoginSessions)
			selfRoute.DELETE("/sessions/:sid", middleware.DisableCache(), controller.DeleteLoginSession)
			selfRoute.POST("/sessions/revoke-others", middleware.DisableCache(), controller.RevokeOtherLoginSessions)
			selfRoute.GET("/self/groups", controller.GetUserGroups)
			selfRoute.GET("/self", controller.GetSelf)
			selfRoute.GET("/models", controller.GetUserModels)
			selfRoute.PUT("/self", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.UpdateSelf)
			selfRoute.DELETE("/self", controller.DeleteSelf)
			selfRoute.GET("/token", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), middleware.DisableCache(), controller.GenerateAccessToken)
			selfRoute.GET("/passkey", controller.PasskeyStatus)
			selfRoute.POST("/passkey/register/begin", middleware.DisableCache(), controller.PasskeyRegisterBegin)
			selfRoute.POST("/passkey/register/finish", middleware.DisableCache(), controller.PasskeyRegisterFinish)
			selfRoute.POST("/passkey/verify/begin", middleware.DisableCache(), controller.PasskeyVerifyBegin)
			selfRoute.POST("/passkey/verify/finish", middleware.DisableCache(), controller.PasskeyVerifyFinish)
			selfRoute.DELETE("/passkey", middleware.DisableCache(), controller.PasskeyDelete)
			selfRoute.GET("/aff", controller.GetAffCode)
			selfRoute.GET("/topup/info", controller.GetTopUpInfo)
			selfRoute.GET("/topup/self", controller.GetUserTopUps)
			selfRoute.POST("/topup", middleware.CriticalRateLimit(), controller.TopUp)
			selfRoute.POST("/pay", middleware.CriticalRateLimit(), controller.RequestEpay)
			selfRoute.POST("/amount", controller.RequestAmount)
			selfRoute.POST("/stripe/pay", middleware.CriticalRateLimit(), controller.RequestStripePay)
			selfRoute.POST("/stripe/amount", controller.RequestStripeAmount)
			selfRoute.POST("/creem/pay", middleware.CriticalRateLimit(), controller.RequestCreemPay)
			selfRoute.POST("/waffo/amount", controller.RequestWaffoAmount)
			selfRoute.POST("/waffo/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPay)
			selfRoute.POST("/waffo-pancake/amount", controller.RequestWaffoPancakeAmount)
			selfRoute.POST("/waffo-pancake/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPancakePay)
			selfRoute.POST("/aff_transfer", middleware.UserCriticalRateLimit("aff-transfer"), controller.TransferAffQuota)
			selfRoute.PUT("/setting", controller.UpdateUserSetting)

			// 2FA routes
			selfRoute.GET("/2fa/status", controller.Get2FAStatus)
			selfRoute.POST("/2fa/setup", middleware.DisableCache(), controller.Setup2FA)
			selfRoute.POST("/2fa/enable", middleware.DisableCache(), controller.Enable2FA)
			selfRoute.POST("/2fa/disable", middleware.DisableCache(), controller.Disable2FA)
			selfRoute.POST("/2fa/backup_codes", middleware.DisableCache(), controller.RegenerateBackupCodes)

			// Check-in routes
			selfRoute.GET("/checkin", controller.GetCheckinStatus)
			selfRoute.POST("/checkin", middleware.TurnstileCheck(), controller.DoCheckin)

			// Custom OAuth bindings
			selfRoute.GET("/oauth/bindings", controller.GetUserOAuthBindings)
			selfRoute.DELETE("/oauth/bindings/:provider_id", controller.UnbindCustomOAuth)
		}

		adminRoute := userRoute.Group("/")
		adminRoute.Use(middleware.AdminAuth())
		{
			adminRoute.GET("/", controller.GetAllUsers)
			adminRoute.GET("/topup", controller.GetAllTopUps)
			adminRoute.POST("/topup/complete", controller.AdminCompleteTopUp)
			adminRoute.GET("/search", controller.SearchUsers)
			adminRoute.GET("/:id/oauth/bindings", controller.GetUserOAuthBindingsByAdmin)
			adminRoute.DELETE("/:id/oauth/bindings/:provider_id", controller.UnbindCustomOAuthByAdmin)
			adminRoute.DELETE("/:id/bindings/:binding_type", controller.AdminClearUserBinding)
			adminRoute.GET("/:id", controller.GetUser)
			adminRoute.POST("/", controller.CreateUser)
			adminRoute.POST("/manage", controller.ManageUser)
			adminRoute.PUT("/", controller.UpdateUser)
			adminRoute.DELETE("/:id", controller.DeleteUser)
			adminRoute.DELETE("/:id/reset_passkey", controller.AdminResetPasskey)

			// Admin 2FA routes
			adminRoute.GET("/2fa/stats", controller.Admin2FAStats)
			adminRoute.DELETE("/:id/2fa", controller.AdminDisable2FA)
		}
	}
}
