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
import type { ImageResolutionPricing } from '../types'

const RESOLUTION_LABELS: Readonly<Record<string, string>> = {
  '1024×1024': '1K',
  '1254×1254': '1K',
  '2048×2048': '2K',
  '3840×2160': '4K',
  '4096×4096': '4K',
}

export function getImageResolutionPriceEntries(
  pricing: ImageResolutionPricing,
  compact: boolean
) {
  const exactEntries = pricing.tiers.map(({ width, height, price }) => {
    const dimensions = `${width}×${height}`
    return { dimensions, size: RESOLUTION_LABELS[dimensions], price }
  })
  const fallback = {
    key: 'fallback',
    label: null,
    price: pricing.fallback_price,
  }

  if (!compact) {
    return [
      ...exactEntries.map(({ dimensions, size, price }) => ({
        key: dimensions,
        label: size ? `${size} (${dimensions})` : dimensions,
        price,
      })),
      fallback,
    ]
  }

  const entries = ['1K', '2K', '4K'].flatMap((label) => {
    const matches = exactEntries.filter(({ size }) => size === label)
    const [first] = matches
    if (!first) return []
    if (matches.every(({ price }) => price === first.price)) {
      return [{ key: label, label, price: first.price }]
    }
    return matches.map(({ dimensions, price }) => ({
      key: dimensions,
      label: `${label} (${dimensions})`,
      price,
    }))
  })
  return entries.length ? entries : [fallback]
}
