package service

import (
	"fmt"
	"math"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
)

// ImageResolutionImage is the non-sensitive billing summary for one generated image.
type ImageResolutionImage struct {
	Width          int     `json:"width,omitempty"`
	Height         int     `json:"height,omitempty"`
	UnitPrice      float64 `json:"unit_price"`
	FallbackReason string  `json:"fallback_reason,omitempty"`
}

type ImageResolutionSettlement struct {
	RequestedCount int                    `json:"requested_count"`
	ActualCount    int                    `json:"actual_count"`
	Images         []ImageResolutionImage `json:"images,omitempty"`
}

// SettleImageResolutionBilling settles the frozen image-resolution reservation and
// writes the normal consume log. It intentionally records no response URLs or data.
func SettleImageResolutionBilling(c *gin.Context, info *relaycommon.RelayInfo, result ImageResolutionSettlement) *types.NewAPIError {
	if info == nil || info.ImageResolutionPrice == nil {
		return nil
	}
	if result.ActualCount != len(result.Images) || result.ActualCount > dto.MaxImageN || result.RequestedCount != info.ImageResolutionRequested || result.RequestedCount < 1 || result.RequestedCount > dto.MaxImageN {
		return types.NewErrorWithStatusCode(fmt.Errorf("invalid image resolution count"), types.ErrorCodeBadResponseBody, http.StatusBadGateway, types.ErrOptionWithSkipRetry())
	}
	var total float64
	for _, item := range result.Images {
		if !finiteNonNegative(item.UnitPrice) {
			return types.NewErrorWithStatusCode(fmt.Errorf("invalid image resolution price"), types.ErrorCodeBadResponseBody, http.StatusBadGateway, types.ErrOptionWithSkipRetry())
		}
		total += item.UnitPrice
	}
	ratio := info.PriceData.GroupRatioInfo.GroupRatio
	if !finiteNonNegative(ratio) || !finiteNonNegative(info.ImageResolutionQuotaUnit) {
		return types.NewErrorWithStatusCode(fmt.Errorf("invalid image resolution quota inputs"), types.ErrorCodeModelPriceError, http.StatusBadGateway, types.ErrOptionWithSkipRetry())
	}
	quota, clamp := common.QuotaRoundChecked(total * ratio * info.ImageResolutionQuotaUnit)
	if clamp != nil || quota < 0 {
		if clamp != nil {
			info.QuotaClamp = clamp
		}
		return types.NewErrorWithStatusCode(fmt.Errorf("invalid image resolution quota"), types.ErrorCodeModelPriceError, http.StatusBadGateway, types.ErrOptionWithSkipRetry())
	}
	if quota > 0 && info.Billing == nil {
		if apiErr := PreConsumeBilling(c, quota, info); apiErr != nil {
			return apiErr
		}
	}
	if err := SettleBilling(c, info, quota); err != nil {
		return types.NewErrorWithStatusCode(err, types.ErrorCodeUpdateDataError, http.StatusBadGateway, types.ErrOptionWithSkipRetry())
	}
	model.UpdateUserUsedQuotaAndRequestCount(info.UserId, quota)
	if quota > 0 {
		model.UpdateChannelUsedQuota(info.ChannelId, quota)
	}
	group := info.PriceData.GroupRatioInfo
	userGroupRatio := -1.0
	if group.HasSpecialRatio {
		userGroupRatio = group.GroupSpecialRatio
	}
	other := GenerateTextOtherInfo(c, info, 0, group.GroupRatio, 0, 0, 0, -1, userGroupRatio)
	delete(other, "model_ratio")
	delete(other, "completion_ratio")
	delete(other, "cache_tokens")
	delete(other, "cache_ratio")
	delete(other, "model_price")
	// Image-resolution logs intentionally omit raw parameter overrides. They can
	// contain secrets such as signed URLs and are unrelated to billing details.
	delete(other, "po")
	other["billing_mode"] = "image_resolution"
	other["image_resolution"] = result
	attachQuotaSaturation(c, info, other)
	model.RecordConsumeLog(c, info.UserId, model.RecordConsumeLogParams{
		ChannelId: info.ChannelId, ModelName: info.OriginModelName, Quota: quota,
		TokenId: info.TokenId, TokenName: c.GetString("token_name"), UseTimeSeconds: int(info.FirstResponseTime.Sub(info.StartTime).Seconds()),
		IsStream: false, Group: info.UsingGroup, Other: other,
	})
	return nil
}

func finiteNonNegative(value float64) bool {
	return value >= 0 && !math.IsNaN(value) && !math.IsInf(value, 0)
}
