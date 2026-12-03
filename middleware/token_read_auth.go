package middleware

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// TokenAuthReadOnly preserves access to historical usage for exhausted or expired keys.
func TokenAuthReadOnly() func(c *gin.Context) {
	return func(c *gin.Context) {
		token := lookupReadToken(c)
		if token == nil || lookupReadTokenUser(c, token.UserId) == nil {
			return
		}

		common.SetContextKey(c, constant.ContextKeyUserId, token.UserId)
		common.SetContextKey(c, constant.ContextKeyTokenId, token.Id)
		common.SetContextKey(c, constant.ContextKeyTokenKey, token.Key)
		c.Next()
	}
}

// TokenBalanceAuth permits enabled and exhausted keys to read their balance, subject to expiry and IP restrictions.
func TokenBalanceAuth() gin.HandlerFunc {
	return func(c *gin.Context) {
		token := lookupReadToken(c)
		if token == nil {
			return
		}
		if token.Status == common.TokenStatusExpired ||
			(token.ExpiredTime != -1 && token.ExpiredTime < common.GetTimestamp()) {
			abortReadTokenAuth(c, http.StatusUnauthorized, common.TranslateMessage(c, i18n.MsgTokenExpired))
			return
		}
		if token.Status != common.TokenStatusEnabled && token.Status != common.TokenStatusExhausted {
			abortReadTokenAuth(c, http.StatusUnauthorized, common.TranslateMessage(c, i18n.MsgTokenStatusUnavailable))
			return
		}
		if message, _ := tokenIPRejection(c, token); message != "" {
			abortReadTokenAuth(c, http.StatusForbidden, message)
			return
		}

		user := lookupReadTokenUser(c, token.UserId)
		if user == nil {
			return
		}
		quota := token.RemainQuota
		if token.UnlimitedQuota {
			quota = user.Quota
		}
		common.SetContextKey(c, constant.ContextKeyTokenBalanceQuota, quota)
		c.Next()
	}
}

// lookupReadToken validates the credential without changing the token's persisted state.
func lookupReadToken(c *gin.Context) *model.Token {
	key := c.GetHeader("Authorization")
	if key == "" {
		abortReadTokenAuth(c, http.StatusUnauthorized, common.TranslateMessage(c, i18n.MsgTokenNotProvided))
		return nil
	}
	if strings.HasPrefix(key, "Bearer ") || strings.HasPrefix(key, "bearer ") {
		key = strings.TrimSpace(key[7:])
	}
	key, _, _ = strings.Cut(strings.TrimPrefix(key, "sk-"), "-")
	if key == "" {
		abortReadTokenAuth(c, http.StatusUnauthorized, common.TranslateMessage(c, i18n.MsgTokenInvalid))
		return nil
	}
	token, err := model.GetTokenByKey(key, false)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			abortReadTokenAuth(c, http.StatusUnauthorized, common.TranslateMessage(c, i18n.MsgTokenInvalid))
		} else {
			common.SysLog("read token authentication: failed to look up token: " + err.Error())
			abortReadTokenAuth(c, http.StatusInternalServerError, common.TranslateMessage(c, i18n.MsgDatabaseError))
		}
		return nil
	}

	if token.Status == common.TokenStatusDisabled {
		abortReadTokenAuth(c, http.StatusUnauthorized, common.TranslateMessage(c, i18n.MsgTokenStatusUnavailable))
		return nil
	}
	return token
}

func lookupReadTokenUser(c *gin.Context, userID int) *model.UserBase {
	user, err := model.GetUserCache(userID)
	if err != nil {
		common.SysLog(fmt.Sprintf("read token authentication: failed to look up user %d: %v", userID, err))
		abortReadTokenAuth(c, http.StatusInternalServerError, common.TranslateMessage(c, i18n.MsgDatabaseError))
		return nil
	}
	if user.Status != common.UserStatusEnabled {
		abortReadTokenAuth(c, http.StatusForbidden, common.TranslateMessage(c, i18n.MsgAuthUserBanned))
		return nil
	}
	return user
}

func abortReadTokenAuth(c *gin.Context, status int, message string) {
	c.AbortWithStatusJSON(status, gin.H{"success": false, "message": message})
}
