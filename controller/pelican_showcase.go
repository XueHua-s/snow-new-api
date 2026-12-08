package controller

import (
	"errors"
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

func GetPelicanShowcase(c *gin.Context) {
	results, err := service.PelicanShowcaseResults(c.Request.Context())
	c.Header("Cache-Control", "no-store")
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"success": false})
		return
	}
	common.ApiSuccess(c, results)
}

func GetPelicanShowcasePreview(c *gin.Context) {
	media, err := service.PelicanShowcasePreview(c.Request.Context(), c.Param("ref"))
	c.Header("Cache-Control", "no-store")
	if errors.Is(err, service.ErrPelicanPreviewNotFound) {
		c.Status(http.StatusNotFound)
		return
	}
	if err != nil {
		c.Status(http.StatusServiceUnavailable)
		return
	}
	defer media.Close()
	c.Header("Content-Security-Policy", "default-src 'none'; sandbox")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Type", "video/webm")
	http.ServeContent(c.Writer, c.Request, "pelican.webm", time.Time{}, media)
}
