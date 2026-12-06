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
import { combineBillingExpr } from '@/features/pricing/lib/billing-expr'

import { safeJsonParse } from '../utils/json-parser'
import { parseImageResolutionPricing } from './image-resolution-pricing'
import type { ModelRatioData } from './model-pricing-core'
import type { ModelPricingSnapshotInput } from './model-pricing-snapshots'

const optionKeys = {
  modelPrice: 'ModelPrice',
  modelRatio: 'ModelRatio',
  cacheRatio: 'CacheRatio',
  createCacheRatio: 'CreateCacheRatio',
  completionRatio: 'CompletionRatio',
  imageRatio: 'ImageRatio',
  audioRatio: 'AudioRatio',
  audioCompletionRatio: 'AudioCompletionRatio',
  billingMode: 'billing_setting.billing_mode',
  billingExpr: 'billing_setting.billing_expr',
  imageResolutionPrices: 'billing_setting.image_resolution_prices',
} satisfies Record<keyof ModelPricingSnapshotInput, string>

const ratioFields = {
  modelRatio: 'ratio',
  cacheRatio: 'cacheRatio',
  createCacheRatio: 'createCacheRatio',
  completionRatio: 'completionRatio',
  imageRatio: 'imageRatio',
  audioRatio: 'audioRatio',
  audioCompletionRatio: 'audioCompletionRatio',
} as const

/** Returns the form settings for replacing or removing pricing for the target models. */
export function updateModelPricing(
  draft: ModelPricingSnapshotInput,
  targetNames: string[],
  data?: ModelRatioData
): Record<string, string> | null {
  const imagePricing = parseImageResolutionPricing(data?.imageResolutionPricing)
  if (data?.imageResolutionPricing && !imagePricing) return null

  const updates: Partial<Record<keyof ModelPricingSnapshotInput, unknown>> = {}
  if (data) {
    const expression =
      data.billingMode === 'tiered_expr'
        ? combineBillingExpr(data.billingExpr || '', data.requestRuleExpr || '')
        : ''
    if (imagePricing) updates.imageResolutionPrices = imagePricing
    if (expression) {
      updates.billingMode = 'tiered_expr'
      updates.billingExpr = expression
    }
    // Expression pricing retains base numeric prices as fallbacks during sync delays.
    if (data.price) {
      const price = Number.parseFloat(data.price)
      if (Number.isFinite(price)) updates.modelPrice = price
    }
    if (data.billingMode === 'tiered_expr' || !data.price) {
      const fields = Object.keys(ratioFields) as (keyof typeof ratioFields)[]
      for (const field of fields) {
        const ratio = Number.parseFloat(data[ratioFields[field]] ?? '')
        if (Number.isFinite(ratio)) updates[field] = ratio
      }
    }
  }

  const options: Record<string, string> = {}
  const fields = Object.keys(optionKeys) as (keyof ModelPricingSnapshotInput)[]
  for (const field of fields) {
    const map = Object.assign(
      Object.create(null) as Record<string, unknown>,
      safeJsonParse<Record<string, unknown>>(draft[field], {
        fallback: {},
        silent: true,
      })
    )
    const value = updates[field]
    for (const name of targetNames) {
      if (value === undefined) delete map[name]
      else map[name] = value
    }
    options[optionKeys[field]] = JSON.stringify(map, null, 2)
  }
  return options
}
