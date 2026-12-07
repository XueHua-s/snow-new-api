import { afterEach, describe, expect, test, vi } from 'vitest'

import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { getImageResolutionPriceEntries } from '../lib/image-resolution-price'
import { getDisplayGroupRatio } from '../lib/model-helpers'
import { formatPerUnitPrice } from '../lib/price'
import type { PricingModel } from '../types'

const pricing = {
  fallback_price: 0.1,
  tiers: [
    { width: 1254, height: 1254, price: 0.1 },
    { width: 2048, height: 2048, price: 0.14 },
    { width: 3840, height: 2160, price: 0.19 },
    { width: 4096, height: 4096, price: 0.19 },
  ],
}

describe('image resolution catalog pricing', () => {
  test('labels the configured sizes and combines equal 4K prices in the compact view', () => {
    expect(getImageResolutionPriceEntries(pricing, true)).toEqual([
      { key: '1K', label: '1K', price: 0.1 },
      { key: '2K', label: '2K', price: 0.14 },
      { key: '4K', label: '4K', price: 0.19 },
    ])
  })

  test('shows exact dimensions for tiers with differing prices under the same label', () => {
    const varied = {
      ...pricing,
      tiers: [pricing.tiers[2], { ...pricing.tiers[3], price: 0.21 }],
    }
    expect(getImageResolutionPriceEntries(varied, true)).toEqual([
      { key: '3840×2160', label: '4K (3840×2160)', price: 0.19 },
      { key: '4096×4096', label: '4K (4096×4096)', price: 0.21 },
    ])
  })

  test('keeps every exact tier, including custom dimensions and explicit free tiers, in details', () => {
    const custom = { width: 2160, height: 3840, price: 0 }
    expect(
      getImageResolutionPriceEntries(
        { ...pricing, tiers: [...pricing.tiers, custom] },
        false
      )
    ).toEqual([
      { key: '1254×1254', label: '1K (1254×1254)', price: 0.1 },
      { key: '2048×2048', label: '2K (2048×2048)', price: 0.14 },
      { key: '3840×2160', label: '4K (3840×2160)', price: 0.19 },
      { key: '4096×4096', label: '4K (4096×4096)', price: 0.19 },
      { key: '2160×3840', label: '2160×3840', price: 0 },
      { key: 'fallback', label: null, price: 0.1 },
    ])
  })

  test('shows the fallback without inventing rates for unconfigured sizes', () => {
    expect(
      getImageResolutionPriceEntries({ fallback_price: 0, tiers: [] }, true)
    ).toEqual([{ key: 'fallback', label: null, price: 0 }])
  })
})

describe('image catalog display pricing', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('uses the site currency and existing selected-group and recharge adjustments', () => {
    const model: PricingModel = {
      id: 1,
      model_name: 'example-image',
      quota_type: 1,
      model_ratio: 0,
      completion_ratio: 0,
      enable_groups: ['standard', 'discount'],
      group_ratio: { standard: 1, discount: 0.5 },
    }
    const state = useSystemConfigStore.getState()
    vi.spyOn(useSystemConfigStore, 'getState').mockReturnValue({
      ...state,
      config: {
        ...state.config,
        currency: { ...DEFAULT_CURRENCY_CONFIG, quotaDisplayType: 'CNY' },
      },
    })

    expect(
      formatPerUnitPrice(0.1, getDisplayGroupRatio(model, 'standard'))
    ).toBe('¥0.1')
    expect(formatPerUnitPrice(0.1, getDisplayGroupRatio(model))).toBe('¥0.05')
    expect(formatPerUnitPrice(0.1, 1, true, 0.8)).toBe('¥0.08')
  })
})
