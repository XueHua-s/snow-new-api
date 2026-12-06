import { act, renderHook } from '@testing-library/react'
import { createRef } from 'react'
import { expect, test } from 'vitest'

import { parseImageResolutionPricing } from '../image-resolution-pricing'
import type { ModelPricingEditorPanelHandle } from '../model-pricing-sheet'
import { useModelPricingPanel } from '../use-model-pricing-panel'

test('commits the current image draft without blur and clears it when disabled', async () => {
  const ref = createRef<ModelPricingEditorPanelHandle>()
  const editData = {
    name: 'image-model',
    imageResolutionPricing:
      '{"fallback_price":4,"tiers":[{"width":1024,"height":1024,"price":2}]}',
  }
  const { result } = renderHook(() => useModelPricingPanel({ editData }, ref))
  const commitDraft = async () => {
    const panel = ref.current
    if (!panel) throw new Error('Model pricing panel is not mounted')
    let payload: Awaited<ReturnType<typeof panel.commitDraft>> | undefined
    await act(async () => {
      payload = await panel.commitDraft()
    })
    return payload
  }

  act(() =>
    result.current.setImagePricingDraft({
      ...result.current.imagePricingDraft,
      fallbackPrice: '',
    })
  )
  expect(await commitDraft()).toBeNull()

  act(() =>
    result.current.setImagePricingDraft({
      ...result.current.imagePricingDraft,
      fallbackPrice: '0',
      tiers: [],
    })
  )
  const updated = await commitDraft()
  expect(parseImageResolutionPricing(updated?.imageResolutionPricing)).toEqual({
    fallback_price: 0,
    tiers: [],
  })

  act(() =>
    result.current.setImagePricingDraft({
      ...result.current.imagePricingDraft,
      enabled: false,
    })
  )
  expect(await commitDraft()).toMatchObject({
    name: 'image-model',
    imageResolutionPricing: undefined,
  })
})

test('changing the selected model reloads its fallback-only price', () => {
  const ref = createRef<ModelPricingEditorPanelHandle>()
  const { result, rerender } = renderHook(
    (editData) => useModelPricingPanel({ editData }, ref),
    {
      initialProps: {
        name: 'first',
        imageResolutionPricing: '{"fallback_price":4}',
      },
    }
  )
  act(() =>
    result.current.setImagePricingDraft({
      ...result.current.imagePricingDraft,
      fallbackPrice: '9',
    })
  )
  rerender({ name: 'second', imageResolutionPricing: '{"fallback_price":0}' })
  expect(result.current.imagePricingDraft).toEqual({
    enabled: true,
    fallbackPrice: '0',
    tiers: [],
  })
})
