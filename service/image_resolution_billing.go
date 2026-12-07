package service

import (
	"errors"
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

// GeneratedImageDimensions contains only the observed dimensions and whether the
// upstream provided just a URL. Zero dimensions indicate that no size was read.
type GeneratedImageDimensions struct {
	Width, Height int
	URLOnly       bool
}

type imageResolutionCharge struct {
	Width          int     `json:"width,omitempty"`
	Height         int     `json:"height,omitempty"`
	UnitPrice      float64 `json:"unit_price"`
	FallbackReason string  `json:"fallback_reason,omitempty"`
}

type imageResolutionSettlement struct {
	RequestedCount int                     `json:"requested_count"`
	ActualCount    int                     `json:"actual_count"`
	Images         []imageResolutionCharge `json:"images,omitempty"`
}

// ReserveImageResolutionQuota secures the total quota for the current quote or actual output.
func ReserveImageResolutionQuota(c *gin.Context, info *relaycommon.RelayInfo, quota int) *types.NewAPIError {
	if quota == 0 {
		return nil
	}
	if info.Billing == nil {
		return PreConsumeBillingWithPolicy(c, quota, info, true)
	}
	if err := info.Billing.Reserve(quota); err != nil {
		var apiErr *types.NewAPIError
		if errors.As(err, &apiErr) {
			return apiErr
		}
		return types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithSkipRetry())
	}
	return nil
}

// SettleImageResolutionBilling settles the frozen image-resolution reservation and
// writes the normal consume log. It intentionally records no response URLs or data.
func SettleImageResolutionBilling(c *gin.Context, info *relaycommon.RelayInfo, images []GeneratedImageDimensions) *types.NewAPIError {
	if info == nil || info.ImageResolutionPrice == nil {
		return nil
	}
	if len(images) > dto.MaxImageN || info.ImageResolutionRequested < 1 || info.ImageResolutionRequested > dto.MaxImageN {
		return types.NewErrorWithStatusCode(fmt.Errorf("invalid image resolution count"), types.ErrorCodeBadResponseBody, http.StatusBadGateway, types.ErrOptionWithSkipRetry())
	}
	result := imageResolutionSettlement{
		RequestedCount: info.ImageResolutionRequested,
		ActualCount:    len(images),
		Images:         make([]imageResolutionCharge, 0, len(images)),
	}
	var total float64
	for _, image := range images {
		price, matched := info.ImageResolutionPrice.Price(image.Width, image.Height)
		charge := imageResolutionCharge{Width: image.Width, Height: image.Height, UnitPrice: price}
		if !matched {
			switch {
			case image.URLOnly:
				charge.FallbackReason = "url_only"
			case image.Width == 0 || image.Height == 0:
				charge.FallbackReason = "unreadable_dimensions"
			default:
				charge.FallbackReason = "unpriced_resolution"
			}
		}
		result.Images = append(result.Images, charge)
		total += price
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
	if apiErr := ReserveImageResolutionQuota(c, info, quota); apiErr != nil {
		return apiErr
	}
	if err := SettleBilling(c, info, quota); err != nil {
		return types.NewErrorWithStatusCode(err, types.ErrorCodeUpdateDataError, http.StatusBadGateway, types.ErrOptionWithSkipRetry())
	}
	model.UpdateUserUsedQuotaAndRequestCount(info.UserId, quota)
	if quota > 0 {
		model.UpdateChannelUsedQuota(info.ChannelId, quota)
	}
	group := info.PriceData.GroupRatioInfo
	other := map[string]interface{}{
		"billing_mode":     "image_resolution",
		"group_ratio":      group.GroupRatio,
		"image_resolution": result,
	}
	if group.HasSpecialRatio {
		other["user_group_ratio"] = group.GroupSpecialRatio
	}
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
