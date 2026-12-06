package relay

import (
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

// These adapters send a JSON generation request and return through OpenaiImageHandler.
func supportsImageResolutionBilling(apiType int) bool {
	switch apiType {
	case constant.APITypeOpenAI, constant.APITypeNewAPI, constant.APITypeOpenRouter,
		constant.APITypeXinference, constant.APITypeXai, constant.APITypeSiliconFlow,
		constant.APITypeAdvancedCustom:
		return true
	default:
		return false
	}
}

func invalidImageBillingRequest(err error) *types.NewAPIError {
	return types.NewErrorWithStatusCode(err, types.ErrorCodeInvalidRequest, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
}

// Count the actual outbound request, including adapter-specific fields and admin
// overrides. Reject duplicate billing fields so upstream parser precedence cannot
// cause the sent count to differ from the reservation.
func outboundImageCount(body []byte, apiType int) (int, error) {
	if !gjson.ValidBytes(body) {
		return 0, errors.New("image resolution billing requires a valid upstream JSON request")
	}
	object := gjson.ParseBytes(body)
	if !object.IsObject() {
		return 0, errors.New("image resolution billing requires an upstream JSON object")
	}

	countField := "n"
	if apiType == constant.APITypeSiliconFlow {
		countField = "batch_size"
	}
	count, seenCount, seenStream := 1, false, false
	var fieldErr error
	object.ForEach(func(key, value gjson.Result) bool {
		field := key.String()
		switch {
		case strings.EqualFold(field, countField):
			n, err := strconv.Atoi(value.Raw)
			if field != countField || seenCount || value.Type != gjson.Number || err != nil || n < 1 || n > dto.MaxImageN {
				fieldErr = fmt.Errorf("upstream %s must be a single integer in [1, %d]", countField, dto.MaxImageN)
				return false
			}
			seenCount, count = true, n
		case strings.EqualFold(field, "stream"):
			if field != "stream" || seenStream || value.Type != gjson.False {
				fieldErr = errors.New("image resolution billing requires a non-streaming upstream request")
				return false
			}
			seenStream = true
		}
		return true
	})
	return count, fieldErr
}

func reserveImageResolutionBilling(c *gin.Context, info *relaycommon.RelayInfo, body []byte) *types.NewAPIError {
	count, err := outboundImageCount(body, info.ApiType)
	if err != nil {
		return invalidImageBillingRequest(err)
	}
	info.ImageResolutionRequested = count
	info.ImageResolutionQuotaUnit = common.QuotaPerUnit
	info.PriceData.GroupRatioInfo = helper.HandleGroupRatio(c, info)
	ratio := info.PriceData.GroupRatioInfo.GroupRatio
	if ratio < 0 || math.IsNaN(ratio) || math.IsInf(ratio, 0) {
		return invalidImageBillingRequest(errors.New("invalid group ratio for image resolution billing"))
	}
	quota, clamp := common.QuotaRoundChecked(float64(count) * info.ImageResolutionPrice.MaxPrice() * ratio * common.QuotaPerUnit)
	if clamp != nil {
		return types.NewErrorWithStatusCode(clamp, types.ErrorCodeInsufficientUserQuota, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
	}
	if quota < 0 {
		return invalidImageBillingRequest(errors.New("invalid quota conversion for image resolution billing"))
	}
	if quota == 0 {
		return nil
	}
	if info.Billing == nil {
		return service.PreConsumeBilling(c, quota, info)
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
