import { describe, expect, test } from 'vitest'

import {
  getBillingDisplayType,
  isFixedTokenExpression,
} from '../lib/billing-display'
import { filterByQuotaType } from '../lib/filters'
import { getCatalogGroups } from '../lib/model-helpers'
import type { PricingModel } from '../types'

const base: PricingModel = {
  id: 1,
  model_name: 'example',
  quota_type: 0,
  enable_groups: [],
  model_ratio: 1,
  completion_ratio: 1,
}
const flat =
  'tier("base", p * 9.257142858 + c * 46.285714286 + cr * 0.462857143 + cc * 9.257142858 + cc1h * 9.257142858)'
const scheduled = `hour("Asia/Shanghai") >= 8 ? tier("peak", p * 2 + c * 4) : ${flat}`

describe('catalog billing labels', () => {
  test('accepts unconditional token coefficients, including cache and exponent rates', () => {
    expect(isFixedTokenExpression(flat)).toBe(true)
    expect(isFixedTokenExpression('v1:tier("base", p*1e+2+c*.5)')).toBe(true)
  })

  test.each([
    scheduled,
    `p > 1000 ? ${flat} : 0`,
    `${flat} * (param("fast") == true ? 2 : 1)`,
    'tier("base", p * 2 + p * 3)',
    'tier("base", p * 2 + len * 3)',
    'tier("base", p * 1e999)',
    'tier("base", p * 2 + 1)',
    'tier("base", p * 2 +)',
    `v2:${flat}`,
  ])('keeps conditional or unknown pricing dynamic: %s', (expr) => {
    expect(isFixedTokenExpression(expr)).toBe(false)
  })

  test('distinguishes resolution quotes from legacy per-request pricing in the filters', () => {
    const request = { ...base, quota_type: 1 }
    const image = {
      ...request,
      image_resolution_price: { tiers: [], fallback_price: 0.15 },
    }
    const fixed = { ...base, billing_mode: 'tiered_expr', billing_expr: flat }
    const dynamic = { ...fixed, billing_expr: scheduled }
    const models = [request, image, base, fixed, dynamic]
    expect(models.map(getBillingDisplayType)).toEqual([
      'request',
      'resolution',
      'token',
      'token',
      'dynamic',
    ])
    expect(filterByQuotaType(models, 'resolution')).toEqual([image])
    expect(filterByQuotaType(models, 'request')).toEqual([request])
    expect(filterByQuotaType(models, 'token')).toEqual([base, fixed])
    expect(filterByQuotaType(models, 'dynamic')).toEqual([dynamic])
  })

  test('orders all groups supplied by each model', () => {
    const ultra = 'gpt(8倍速)-fast-ultra'
    const groups = getCatalogGroups({
      ...base,
      enable_groups: [ultra, 'gpt-fast', 'default', ultra],
    })
    expect(groups[0]).toBe('default')
    expect(groups).toHaveLength(3)
    expect(groups).toEqual(
      expect.arrayContaining(['default', 'gpt-fast', ultra])
    )
    expect(getCatalogGroups({ ...base, enable_groups: [ultra] })).toEqual([
      ultra,
    ])
  })
})
