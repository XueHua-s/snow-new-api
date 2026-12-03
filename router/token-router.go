package router

import (
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/gin-gonic/gin"
)

func registerTokenRoutes(apiRouter *gin.RouterGroup) {
	tokenRoute := apiRouter.Group("/token")
	tokenRoute.Use(middleware.UserAuth())
	{
		tokenRoute.GET("/", controller.GetAllTokens)
		tokenRoute.GET("/search", middleware.SearchRateLimit(), controller.SearchTokens)
		tokenRoute.GET("/auto-groups", controller.GetTokenAutoGroups)
		tokenRoute.GET("/:id", controller.GetToken)
		tokenRoute.POST("/:id/key", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKey)
		tokenRoute.POST("/", controller.AddToken)
		tokenRoute.PUT("/", controller.UpdateToken)
		tokenRoute.DELETE("/:id", controller.DeleteToken)
		tokenRoute.POST("/batch", controller.DeleteTokenBatch)
		tokenRoute.POST("/batch/keys", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKeysBatch)
	}

	usageRoute := apiRouter.Group("/usage")
	usageRoute.Use(middleware.CORS(), middleware.CriticalRateLimit())
	{
		tokenUsageRoute := usageRoute.Group("/token")
		{
			tokenUsageRoute.GET("/", middleware.TokenAuthReadOnly(), controller.GetTokenUsage)
			tokenUsageRoute.GET("/balance", middleware.DisableCache(), middleware.TokenBalanceAuth(), controller.GetTokenBalance)
		}
	}
}
