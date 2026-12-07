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
import { formatBillingCurrencyFromUSD } from '@/lib/currency'

import { FILTER_ALL, TOKEN_UNIT_DIVISORS } from '../constants'
import type { PricingModel, TokenUnit } from '../types'
import {
  parseTiersFromExpr,
  splitBillingExprAndRequestRules,
  tryParseRequestRuleExpr,
  type ParsedTier,
} from './billing-expr'
import { BILLING_PRICING_VARS, type BillingVar } from './billing-variables'
import { getConfiguredGroupRatio, getDisplayGroupRatio } from './model-helpers'

export type DynamicPriceOptions = {
  tokenUnit: TokenUnit
  showRechargePrice?: boolean
  priceRate?: number
  usdExchangeRate?: number
  groupRatioMultiplier?: number
}

export type DynamicPriceEntry = {
  key: string
  field: string
  label: string
  shortLabel: string
  value: number
  formatted: string
  variable: BillingVar
}

export type DynamicPricingSummary = {
  tiers: ParsedTier[]
  tier: ParsedTier | null
  tierCount: number
  hasRequestRules: boolean
  isSpecialExpression: boolean
  rawExpression: string
  entries: DynamicPriceEntry[]
  primaryEntries: DynamicPriceEntry[]
  secondaryEntries: DynamicPriceEntry[]
}

const PRIMARY_DYNAMIC_FIELDS = new Set(['inputPrice', 'outputPrice'])

export function getBillingExpression(
  model: PricingModel,
  group?: string
): string {
  const override = group && model.group_billing_expr?.[group]
  return (
    override ||
    (model.billing_mode === 'tiered_expr' ? model.billing_expr || '' : '')
  )
}

export function getSummaryPricingGroup(
  model: PricingModel,
  selectedGroup?: string
): string | undefined {
  const groups = model.enable_groups ?? []
  if (
    selectedGroup &&
    selectedGroup !== FILTER_ALL &&
    groups.includes(selectedGroup)
  ) {
    return selectedGroup
  }
  if (!model.group_billing_expr) return undefined
  const visibleGroups = groups.filter((group) =>
    Object.hasOwn(model.group_ratio ?? {}, group)
  )
  return visibleGroups.includes('default') ? 'default' : visibleGroups[0]
}

export function hasTimePricingRules(expression: string): boolean {
  const { requestRuleExpr } = splitBillingExprAndRequestRules(expression)
  return (
    tryParseRequestRuleExpr(requestRuleExpr)?.some((rule) =>
      rule.conditions.some((condition) => condition.source === 'time')
    ) ?? false
  )
}

export function getDynamicDisplayGroupRatio(
  model: PricingModel,
  selectedGroup?: string
): number {
  const group = getSummaryPricingGroup(model, selectedGroup)
  return group
    ? getConfiguredGroupRatio(model.group_ratio ?? {}, group)
    : getDisplayGroupRatio(model, selectedGroup)
}

function applyRechargeRate(
  price: number,
  showWithRecharge: boolean,
  priceRate: number,
  usdExchangeRate: number
): number {
  if (!showWithRecharge) return price
  return (price * priceRate) / usdExchangeRate
}

export function formatDynamicUnitPrice(
  valuePerMillionTokens: number,
  options: DynamicPriceOptions
): string {
  const groupRatio = options.groupRatioMultiplier ?? 1
  const priceRate = options.priceRate ?? 1
  const usdExchangeRate = options.usdExchangeRate ?? 1
  const priceUSD =
    (valuePerMillionTokens * groupRatio) /
    TOKEN_UNIT_DIVISORS[options.tokenUnit]
  const displayPrice = applyRechargeRate(
    priceUSD,
    options.showRechargePrice ?? false,
    priceRate,
    usdExchangeRate
  )

  return formatBillingCurrencyFromUSD(displayPrice, {
    digitsLarge: 4,
    digitsSmall: 6,
    abbreviate: false,
  })
}

export function getDynamicPriceEntries(
  tier: ParsedTier | null,
  options: DynamicPriceOptions
): DynamicPriceEntry[] {
  if (!tier) return []

  return BILLING_PRICING_VARS.flatMap((variable) => {
    if (!variable.field) return []
    const value = Number(tier[variable.field])
    if (!Number.isFinite(value) || value <= 0) return []

    return [
      {
        key: variable.key,
        field: variable.field,
        label: variable.label,
        shortLabel: variable.shortLabel,
        value,
        formatted: formatDynamicUnitPrice(value, options),
        variable,
      },
    ]
  }).sort((a, b) => {
    const aPrimary = PRIMARY_DYNAMIC_FIELDS.has(a.field)
    const bPrimary = PRIMARY_DYNAMIC_FIELDS.has(b.field)
    if (aPrimary !== bPrimary) return aPrimary ? -1 : 1
    return 0
  })
}

export function getDynamicPricingSummary(
  model: PricingModel,
  options: DynamicPriceOptions,
  group?: string
): DynamicPricingSummary | null {
  const rawExpression = getBillingExpression(model, group)
  if (!rawExpression) return null

  const { billingExpr, requestRuleExpr } =
    splitBillingExprAndRequestRules(rawExpression)
  const tiers = parseTiersFromExpr(billingExpr)
  const tier = tiers[0] || null
  const entries = getDynamicPriceEntries(tier, options)

  return {
    tiers,
    tier,
    tierCount: tiers.length,
    hasRequestRules: Boolean(tryParseRequestRuleExpr(requestRuleExpr)?.length),
    isSpecialExpression: rawExpression.trim().length > 0 && tiers.length === 0,
    rawExpression,
    entries,
    primaryEntries: entries.filter((entry) =>
      PRIMARY_DYNAMIC_FIELDS.has(entry.field)
    ),
    secondaryEntries: entries.filter(
      (entry) => !PRIMARY_DYNAMIC_FIELDS.has(entry.field)
    ),
  }
}
