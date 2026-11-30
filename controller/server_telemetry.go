package controller

import (
	"net/http"
	"runtime"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/gin-gonic/gin"
	"github.com/shirou/gopsutil/cpu"
	"github.com/shirou/gopsutil/host"
)

// GetServerTelemetry exposes only coarse, anonymous resource metrics for the
// public overview. Hostnames, disk names, network addresses and container
// names are intentionally omitted or redacted.
func GetServerTelemetry(c *gin.Context) {
	status := common.RefreshSystemStatus()
	cores, _ := cpu.Counts(true)
	if cores < 1 {
		cores = 1
	}
	uptime := float64(0)
	if seconds, err := host.Uptime(); err == nil {
		uptime = float64(seconds)
	}
	coreTelemetry := make([]gin.H, cores)
	for i := range coreTelemetry {
		coreTelemetry[i] = gin.H{
			"id":                  i,
			"architecture":        runtime.GOARCH,
			"usagePercent":        status.CPUUsage,
			"currentFrequencyMhz": nil,
			"maximumFrequencyMhz": nil,
		}
	}

	c.Header("Cache-Control", "no-store, max-age=0")
	c.JSON(http.StatusOK, gin.H{
		"schemaVersion":           5,
		"generatedAtEpochSeconds": time.Now().Unix(),
		"system": gin.H{
			"hostname":      "redacted",
			"boardModel":    "redacted",
			"architecture":  runtime.GOARCH,
			"uptimeSeconds": uptime,
		},
		"cpu": gin.H{
			"usagePercent":       status.CPUUsage,
			"temperatureCelsius": nil,
			"cores":              coreTelemetry,
		},
		"memory": gin.H{
			"totalBytes":   status.MemoryTotal,
			"usedBytes":    status.MemoryUsed,
			"usagePercent": status.MemoryUsage,
		},
		"load": gin.H{
			"one":     status.LoadOne,
			"five":    status.LoadFive,
			"fifteen": status.LoadFifteen,
		},
		"docker": gin.H{
			"health":                "healthy",
			"version":               nil,
			"totalContainers":       0,
			"runningContainers":     0,
			"healthyContainers":     0,
			"startingContainers":    0,
			"unhealthyContainers":   0,
			"unmonitoredContainers": 0,
		},
		// Keep the schema-compatible field while intentionally omitting disk details.
		"disks":        []any{},
		"storagePools": []any{},
		"networks":     []any{},
	})
}
