package controller

import (
	"errors"
	"net/http"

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
	svg, err := service.PelicanShowcasePreview(c.Request.Context(), c.Param("ref"))
	c.Header("Cache-Control", "no-store")
	if errors.Is(err, service.ErrPelicanPreviewNotFound) {
		c.Status(http.StatusNotFound)
		return
	}
	if err != nil {
		c.Status(http.StatusServiceUnavailable)
		return
	}
	c.Header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(http.StatusOK, "text/html; charset=utf-8", svg)
}
