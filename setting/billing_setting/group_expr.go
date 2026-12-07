package billing_setting

import (
	"fmt"
	"strings"
	"sync/atomic"

	"github.com/QuantumNous/new-api/common"
)

const GroupExprOptionKey = "billing_setting.group_billing_expr"

type groupExprConfig map[string]map[string]string

var groupExprs atomic.Pointer[groupExprConfig]

func parseGroupExprConfig(raw string) (groupExprConfig, error) {
	var cfg groupExprConfig
	if err := common.UnmarshalJsonStr(raw, &cfg); err != nil {
		return nil, err
	}
	for group, models := range cfg {
		if strings.TrimSpace(group) == "" || group == "auto" {
			return nil, fmt.Errorf("invalid billing expression group %q", group)
		}
		for model, expression := range models {
			if strings.TrimSpace(model) == "" || strings.TrimSpace(expression) == "" {
				return nil, fmt.Errorf("empty model or expression in group %q", group)
			}
			if err := SmokeTestExpr(expression); err != nil {
				return nil, fmt.Errorf("billing expression for %q in %q: %w", model, group, err)
			}
		}
	}
	return cfg, nil
}

func ValidateGroupExprConfig(raw string) error {
	_, err := parseGroupExprConfig(raw)
	return err
}

func LoadGroupExprConfig(raw string) error {
	cfg, err := parseGroupExprConfig(raw)
	if err != nil {
		return err
	}
	groupExprs.Store(&cfg)
	return nil
}

// GroupExprsForModel returns a request-owned snapshot of the model's overrides.
// Its caller may retain the result across retries and concurrent option reloads.
func GroupExprsForModel(model string) map[string]string {
	cfg := groupExprs.Load()
	if cfg == nil {
		return nil
	}
	var expressions map[string]string
	for group, models := range *cfg {
		if expr, ok := models[model]; ok {
			if expressions == nil {
				expressions = map[string]string{}
			}
			expressions[group] = expr
		}
	}
	return expressions
}
