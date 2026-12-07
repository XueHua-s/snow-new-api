/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QUOTA_TYPES } from '../constants'
import type { PricingModel } from '../types'
import { BILLING_PRICING_VARS } from './billing-variables'
import { getBillingExpression, getSummaryPricingGroup, hasTimePricingRules } from './dynamic-price'
import { isTokenBasedModel } from './model-helpers'

const tokenVariables = new Set(BILLING_PRICING_VARS.map(({ key }) => key))

// The price parser extracts tiers from larger expressions, so use a full
// expression check before presenting these coefficients as fixed unit rates.
export function isFixedTokenExpression(expression: string): boolean {
  const tier = /^(?:v1:)?tier\("[^"\\]*",\s*([^)]+)\)$/.exec(expression.trim())
  if (!tier) return false

  const seen = new Set<string>()
  let remaining = tier[1].trim()
  for (;;) {
    const match =
      /^(\w+)\s*\*\s*((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(\+\s*|$)/.exec(
        remaining
      )
    if (!match) return false
    const [, variable, rate, separator] = match
    if (
      !tokenVariables.has(variable) ||
      seen.has(variable) ||
      !Number.isFinite(Number(rate))
    ) {
      return false
    }
    if (!separator) return true
    seen.add(variable)
    remaining = remaining.slice(match[0].length)
  }
}

export function getBillingDisplayType(model: PricingModel) {
  if (model.image_resolution_price) return QUOTA_TYPES.RESOLUTION
  const expression = getBillingExpression(model, getSummaryPricingGroup(model))
  if (expression) {
    if (hasTimePricingRules(expression)) return QUOTA_TYPES.DYNAMIC
    if (isFixedTokenExpression(expression) || /^len\s*<=\s*\d+\s*\?/.test(expression)) {
      return QUOTA_TYPES.TOKEN
    }
    return QUOTA_TYPES.DYNAMIC
  }
  return isTokenBasedModel(model) ? QUOTA_TYPES.TOKEN : QUOTA_TYPES.REQUEST
}
