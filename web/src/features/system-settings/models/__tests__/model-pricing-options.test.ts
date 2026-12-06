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
import { renderHook } from '@testing-library/react'
import { assert, describe, expect, it } from 'vitest'

import { updateModelPricing } from '../model-pricing-options'
import { buildModelSnapshots } from '../model-pricing-snapshots'
import { useModelPricingRows } from '../use-model-pricing-rows'

const imagePricesKey = 'billing_setting.image_resolution_prices'
const savedImagePricing = { fallback_price: 2, tiers: [] }
const editedImagePricing = {
  fallback_price: 0,
  tiers: [{ width: 1024, height: 768, price: 5 }],
}
const savedOptions = {
  modelPrice: '{}',
  modelRatio: '{"source": 1, "target": 4, "other": 7}',
  cacheRatio: '{}',
  createCacheRatio: '{}',
  completionRatio: '{}',
  imageRatio: '{}',
  audioRatio: '{}',
  audioCompletionRatio: '{}',
  billingMode: '{}',
  billingExpr: '{}',
  imageResolutionPrices: JSON.stringify({
    source: savedImagePricing,
    target: savedImagePricing,
    other: savedImagePricing,
  }),
}

describe('per-model image resolution pricing options', () => {
  it('copies the current image and token prices while preserving unrelated models', () => {
    const updated = updateModelPricing(savedOptions, ['source', 'target'], {
      name: 'source',
      ratio: '3',
      imageResolutionPricing: JSON.stringify(editedImagePricing),
    })
    assert(updated)
    expect(JSON.parse(updated[imagePricesKey])).toEqual({
      source: editedImagePricing,
      target: editedImagePricing,
      other: savedImagePricing,
    })
    expect(JSON.parse(updated.ModelRatio)).toEqual({
      source: 3,
      target: 3,
      other: 7,
    })

    const reloaded = buildModelSnapshots({
      ...savedOptions,
      modelRatio: updated.ModelRatio,
      imageResolutionPrices: updated[imagePricesKey],
    }).find((row) => row.name === 'target')
    expect(reloaded?.imageResolutionPricing).toEqual(
      JSON.stringify(editedImagePricing)
    )
  })

  it('shows an image-only draft change until the updated options are saved', () => {
    const editedOptions = {
      ...savedOptions,
      imageResolutionPrices: JSON.stringify({
        source: editedImagePricing,
        target: savedImagePricing,
        other: savedImagePricing,
      }),
    }
    const { result, rerender } = renderHook(useModelPricingRows, {
      initialProps: {
        saved: savedOptions,
        draft: savedOptions,
        filterMode: 'all',
      },
    })
    expect(
      result.current.models.find((row) => row.name === 'source')?.isDraftChanged
    ).toBe(false)

    rerender({ saved: savedOptions, draft: editedOptions, filterMode: 'all' })
    const edited = result.current.models.find((row) => row.name === 'source')
    expect(edited?.isDraftChanged).toBe(true)
    expect(edited?.draft?.imageResolutionPricing).toBe(
      JSON.stringify(editedImagePricing)
    )

    rerender({ saved: editedOptions, draft: editedOptions, filterMode: 'all' })
    const saved = result.current.models.find((row) => row.name === 'source')
    expect(saved?.isDraftChanged).toBe(false)
    expect(saved?.saved?.imageResolutionPricing).toBe(
      JSON.stringify(editedImagePricing)
    )
  })

  it('removes only the selected model’s image pricing when switched off or deleted', () => {
    const disabled = updateModelPricing(savedOptions, ['source'], {
      name: 'source',
      ratio: '1',
    })
    assert(disabled)
    expect(JSON.parse(disabled[imagePricesKey])).toEqual({
      target: savedImagePricing,
      other: savedImagePricing,
    })
    expect(JSON.parse(disabled.ModelRatio)).toEqual({
      source: 1,
      target: 4,
      other: 7,
    })

    const deleted = updateModelPricing(savedOptions, ['target'])
    assert(deleted)
    expect(JSON.parse(deleted[imagePricesKey])).toEqual({
      source: savedImagePricing,
      other: savedImagePricing,
    })
    expect(JSON.parse(deleted.ModelRatio)).toEqual({ source: 1, other: 7 })
  })

  it('rejects an invalid image draft before it can update any options', () => {
    expect(
      updateModelPricing(savedOptions, ['source', 'target'], {
        name: 'source',
        ratio: '10',
        imageResolutionPricing: '{"fallback_price":-1,"tiers":[]}',
      })
    ).toBeNull()
  })
})
