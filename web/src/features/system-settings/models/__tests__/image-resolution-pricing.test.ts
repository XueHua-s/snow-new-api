import { describe, expect, test } from 'vitest'

import { getImageResolutionPrice, validateImageResolutionPricing } from '../image-resolution-pricing'

const validPricing = { fallback_price: 0.015, tiers: [{ width: 1024, height: 1024, price: 0.01 }] }

describe('image resolution pricing validation', () => {
  test('accepts fallback-only pricing and explicit zero', () => {
    expect(validateImageResolutionPricing({ fallback_price: 0, tiers: [] })).toEqual({ valid: true })
  })

  test.each([
    ['missing fallback', { tiers: [] }],
    ['negative price', { ...validPricing, fallback_price: -1 }],
    ['infinite price', { ...validPricing, fallback_price: Infinity }],
    ['dimension beyond limit', { ...validPricing, tiers: [{ width: 65536, height: 1, price: 0 }] }],
    ['fractional dimensions', { ...validPricing, tiers: [{ width: 2.5, height: 1, price: 0 }] }],
    ['duplicate oriented size', { ...validPricing, tiers: [...validPricing.tiers, { width: 1024, height: 1024, price: 0.02 }] }],
  ])('rejects %s', (_label, value) => {
    expect(validateImageResolutionPricing(value).valid).toBe(false)
  })

  test('uses exact oriented size and falls back for unlisted output', () => {
    expect(getImageResolutionPrice(validPricing, 1024, 1024)).toBe(0.01)
    expect(getImageResolutionPrice(validPricing, 1024, 1536)).toBe(0.015)
    expect(getImageResolutionPrice(validPricing, 1536, 1024)).toBe(0.015)
  })
})
