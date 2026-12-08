package controller

import (
	"errors"
	"fmt"
	"html"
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
	artwork, err := service.PelicanShowcasePreview(c.Request.Context(), c.Param("ref"))
	c.Header("Cache-Control", "no-store")
	c.Header("Content-Security-Policy", service.PelicanArtworkCSP)
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Referrer-Policy", "no-referrer")
	if errors.Is(err, service.ErrPelicanPreviewNotFound) {
		c.Status(http.StatusNotFound)
		return
	}
	if err != nil {
		c.Status(http.StatusServiceUnavailable)
		return
	}
	c.Header("Content-Type", "text/html; charset=utf-8")
	if c.Request.Method == http.MethodHead {
		c.Status(http.StatusOK)
		return
	}
	_, _ = fmt.Fprintf(c.Writer, `<!doctype html><html><head><meta charset="utf-8"><title>Pelican artwork</title><style>html,body{margin:0;height:100%%;overflow:hidden}iframe{display:block;width:100%%;height:100%%;border:0}</style></head><body><iframe title="Pelican artwork" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="%s"></iframe></body></html>`, html.EscapeString(artwork.HTML))
}
