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
import { useCallback } from 'react'

import type { ModelRatioData } from './model-pricing-core'
import { updateModelPricing } from './model-pricing-options'
import type { ModelPricingSnapshotInput } from './model-pricing-snapshots'

export function useModelPricingPersistence(
  draft: ModelPricingSnapshotInput,
  onChange: (field: string, value: string) => void
) {
  const {
    modelPrice,
    modelRatio,
    cacheRatio,
    createCacheRatio,
    completionRatio,
    imageRatio,
    audioRatio,
    audioCompletionRatio,
    billingMode,
    billingExpr,
    imageResolutionPrices,
  } = draft

  const writePricingOptions = useCallback(
    (targetNames: string[], data?: ModelRatioData) => {
      const updates = updateModelPricing(
        {
          modelPrice,
          modelRatio,
          cacheRatio,
          createCacheRatio,
          completionRatio,
          imageRatio,
          audioRatio,
          audioCompletionRatio,
          billingMode,
          billingExpr,
          imageResolutionPrices,
        },
        targetNames,
        data
      )
      if (!updates) return false
      for (const [field, value] of Object.entries(updates)) {
        onChange(field, value)
      }
      return true
    },
    [
      modelPrice,
      modelRatio,
      cacheRatio,
      createCacheRatio,
      completionRatio,
      imageRatio,
      audioRatio,
      audioCompletionRatio,
      billingMode,
      billingExpr,
      imageResolutionPrices,
      onChange,
    ]
  )

  return { writePricingOptions }
}
