export type ImageResolutionTier = { width: number; height: number; price: number }
export type ImageResolutionPricing = { fallback_price: number; tiers: ImageResolutionTier[] }

export const MAX_IMAGE_COUNT = 128
export const MAX_IMAGE_PRICE = 1_000_000

export function parseImageResolutionPricing(value?: string): ImageResolutionPricing | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    return validateImageResolutionPricing(parsed).valid
      ? (parsed as ImageResolutionPricing)
      : null
  } catch {
    return null
  }
}

export function validateImageResolutionPricing(value: unknown): { valid: boolean; error?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { valid: false, error: 'Resolution pricing must be an object.' }
  const candidate = value as Record<string, unknown>
  if (typeof candidate.fallback_price !== 'number' || !Number.isFinite(candidate.fallback_price) || candidate.fallback_price < 0 || candidate.fallback_price > MAX_IMAGE_PRICE) return { valid: false, error: 'Fallback price must be a finite number from 0 to 1000000.' }
  if (!Array.isArray(candidate.tiers)) return { valid: false, error: 'Resolution tiers must be an array.' }
  const pairs = new Set<string>()
  for (const tier of candidate.tiers) {
    if (!tier || typeof tier !== 'object') return { valid: false, error: 'Each tier must be an object.' }
    const item = tier as Record<string, unknown>
    if (typeof item.width !== 'number' || typeof item.height !== 'number' || !Number.isInteger(item.width) || item.width < 1 || item.width > 65535 || !Number.isInteger(item.height) || item.height < 1 || item.height > 65535) return { valid: false, error: 'Tier dimensions must be integers from 1 to 65535.' }
    if (typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price < 0 || item.price > MAX_IMAGE_PRICE) return { valid: false, error: 'Tier prices must be finite numbers from 0 to 1000000.' }
    const pair = `${item.width}x${item.height}`
    if (pairs.has(pair)) return { valid: false, error: 'Tier dimensions must not repeat.' }
    pairs.add(pair)
  }
  return { valid: true }
}

export function formatImageResolutionPricing(value: ImageResolutionPricing): string {
  return JSON.stringify({ fallback_price: value.fallback_price, tiers: value.tiers })
}

export function getImageResolutionReservation(value: ImageResolutionPricing, count: number): number {
  return value.tiers.reduce((maximum, tier) => Math.max(maximum, tier.price), value.fallback_price) * count
}

export function getImageResolutionPrice(value: ImageResolutionPricing, width: number, height: number) {
  return value.tiers.find((tier) => tier.width === width && tier.height === height)?.price ?? value.fallback_price
}
