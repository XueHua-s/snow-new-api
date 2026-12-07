export type ImageResolutionTier = {
  width: number
  height: number
  price: number
}
export type ImageResolutionPricing = {
  fallback_price: number
  tiers: ImageResolutionTier[]
}

export const MAX_IMAGE_COUNT = 128
export const MAX_IMAGE_DIMENSION = 65535
export const MAX_IMAGE_PRICE = 1_000_000

export function parseImageResolutionPricing(
  value?: string
): ImageResolutionPricing | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (!validateImageResolutionPricing(parsed).valid) return null
    const { fallback_price, tiers = [] } = parsed as ImageResolutionPricing
    return { fallback_price, tiers }
  } catch {
    return null
  }
}

export function validateImageResolutionPricing(
  value: unknown
): { valid: true } | { valid: false; error: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { valid: false, error: 'Resolution pricing must be an object.' }
  }
  const candidate = value as Record<string, unknown>
  if (
    typeof candidate.fallback_price !== 'number' ||
    !Number.isFinite(candidate.fallback_price) ||
    candidate.fallback_price < 0 ||
    candidate.fallback_price > MAX_IMAGE_PRICE
  ) {
    return {
      valid: false,
      error: 'Fallback price must be a finite number from 0 to 1000000.',
    }
  }
  if (candidate.tiers !== undefined && !Array.isArray(candidate.tiers)) {
    return { valid: false, error: 'Resolution tiers must be an array.' }
  }
  const pairs = new Set<string>()
  for (const tier of candidate.tiers ?? []) {
    if (!tier || typeof tier !== 'object') {
      return { valid: false, error: 'Each tier must be an object.' }
    }
    const item = tier as Record<string, unknown>
    if (
      typeof item.width !== 'number' ||
      typeof item.height !== 'number' ||
      !Number.isInteger(item.width) ||
      item.width < 1 ||
      item.width > MAX_IMAGE_DIMENSION ||
      !Number.isInteger(item.height) ||
      item.height < 1 ||
      item.height > MAX_IMAGE_DIMENSION
    ) {
      return {
        valid: false,
        error: 'Tier dimensions must be integers from 1 to 65535.',
      }
    }
    if (
      typeof item.price !== 'number' ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      item.price > MAX_IMAGE_PRICE
    ) {
      return {
        valid: false,
        error: 'Tier prices must be finite numbers from 0 to 1000000.',
      }
    }
    const pair = `${item.width}x${item.height}`
    if (pairs.has(pair)) {
      return { valid: false, error: 'Tier dimensions must not repeat.' }
    }
    pairs.add(pair)
  }
  return { valid: true }
}

export function formatImageResolutionPricing(
  value: ImageResolutionPricing
): string {
  return JSON.stringify({
    fallback_price: value.fallback_price,
    tiers: value.tiers,
  })
}

export function getImageResolutionReservation(
  value: ImageResolutionPricing,
  count: number
): number {
  return (
    value.tiers.reduce(
      (maximum, tier) => Math.max(maximum, tier.price),
      value.fallback_price
    ) * count
  )
}

export function getImageResolutionPrice(
  value: ImageResolutionPricing,
  width: number,
  height: number
) {
  return (
    value.tiers.find((tier) => tier.width === width && tier.height === height)
      ?.price ?? value.fallback_price
  )
}

export type ImageResolutionDraftTier = {
  id: number
  width: string
  height: string
  price: string
}
export type ImageResolutionDraft = {
  enabled: boolean
  fallbackPrice: string
  tiers: ImageResolutionDraftTier[]
}

export function createImagePricingDraft(value?: string): ImageResolutionDraft {
  const pricing = parseImageResolutionPricing(value)
  return {
    enabled: Boolean(value?.trim()),
    fallbackPrice: pricing ? String(pricing.fallback_price) : '',
    tiers:
      pricing?.tiers.map(({ width, height, price }, id) => ({
        id,
        width: String(width),
        height: String(height),
        price: String(price),
      })) ?? [],
  }
}

export function resolveImagePricingDraft(
  draft: ImageResolutionDraft
):
  | { valid: true; pricing?: ImageResolutionPricing }
  | { valid: false; error: string } {
  if (!draft.enabled) return { valid: true }

  const numberOrNaN = (text: string) =>
    text.trim() ? Number(text) : Number.NaN
  const pricing = {
    fallback_price: numberOrNaN(draft.fallbackPrice),
    tiers: draft.tiers.map(({ width, height, price }) => ({
      width: numberOrNaN(width),
      height: numberOrNaN(height),
      price: numberOrNaN(price),
    })),
  }
  const validation = validateImageResolutionPricing(pricing)
  return validation.valid ? { valid: true, pricing } : validation
}

export function getImageResolutionPreview(
  pricing: ImageResolutionPricing,
  width: number,
  height: number,
  count: number
) {
  if (
    ![width, height].every(
      (size) =>
        Number.isInteger(size) && size >= 1 && size <= MAX_IMAGE_DIMENSION
    ) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_IMAGE_COUNT
  ) {
    return null
  }
  const unitPrice = getImageResolutionPrice(pricing, width, height)
  return {
    unitPrice,
    total: unitPrice * count,
    reservation: getImageResolutionReservation(pricing, count),
  }
}
