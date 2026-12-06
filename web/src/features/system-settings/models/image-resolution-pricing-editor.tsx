/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { ImageResolutionPricing, ImageResolutionTier } from './image-resolution-pricing'
import {
  formatImageResolutionPricing,
  getImageResolutionPrice,
  getImageResolutionReservation,
  validateImageResolutionPricing,
  MAX_IMAGE_COUNT,
  MAX_IMAGE_PRICE,
} from './image-resolution-pricing'
import { formatPricingNumber } from './pricing-format'

type Props = {
  modelName: string
  value?: string
  onChange: (value: string) => void
}
type DraftTier = { width: string; height: string; price: string }
const blankTier = (): DraftTier => ({ width: '', height: '', price: '' })
const toDraft = (tier: ImageResolutionTier): DraftTier => ({ width: String(tier.width), height: String(tier.height), price: String(tier.price) })

export function ImageResolutionPricingEditor(props: Props) {
  const { t } = useTranslation()
  const [enabled, setEnabled] = useState(Boolean(props.value))
  const [fallbackPrice, setFallbackPrice] = useState('')
  const [tiers, setTiers] = useState<DraftTier[]>([])
  const [sampleWidth, setSampleWidth] = useState('1024')
  const [sampleHeight, setSampleHeight] = useState('1024')
  const [sampleCount, setSampleCount] = useState('1')
  const [touched, setTouched] = useState(false)
  const modelRef = useRef(props.modelName)

  useEffect(() => {
    const modelChanged = modelRef.current !== props.modelName
    if (touched && !modelChanged) return
    modelRef.current = props.modelName
    let parsed: ImageResolutionPricing | null = null
    try {
      parsed = props.value ? (JSON.parse(props.value) as ImageResolutionPricing) : null
    } catch {
      parsed = null
    }
    setEnabled(Boolean(parsed))
    setFallbackPrice(parsed ? String(parsed.fallback_price) : '')
    setTiers(parsed?.tiers.map(toDraft) ?? [])
    setTouched(false)
  }, [props.modelName, props.value, touched])

  const numberOrNaN = (text: string) => text.trim() === '' ? Number.NaN : Number(text)
  const candidate: ImageResolutionPricing = {
    fallback_price: numberOrNaN(fallbackPrice),
    tiers: tiers.map((tier) => ({ width: numberOrNaN(tier.width), height: numberOrNaN(tier.height), price: numberOrNaN(tier.price) })),
  }
  const validation = enabled ? validateImageResolutionPricing(candidate) : { valid: true }
  const count = Number(sampleCount)
  const width = Number(sampleWidth)
  const height = Number(sampleHeight)
  const previewValid = Number.isInteger(count) && count >= 1 && count <= MAX_IMAGE_COUNT && Number.isInteger(width) && width >= 1 && width <= 65535 && Number.isInteger(height) && height >= 1 && height <= 65535 && validation.valid
  const unitPrice = validation.valid ? getImageResolutionPrice(candidate, width, height) : 0
  const reservation = validation.valid
    ? getImageResolutionReservation(candidate, count)
    : 0
  const canSave = validation.valid && (!enabled || fallbackPrice.trim() !== '')

  const updateTiers = (next: DraftTier[]) => { setTouched(true); setTiers(next) }
  const updateFallback = (next: string) => { setTouched(true); setFallbackPrice(next) }
  const handleEnable = (next: boolean) => {
    setTouched(true)
    setEnabled(next)
    if (!next) props.onChange('')
    else if (canSave) props.onChange(formatImageResolutionPricing(candidate))
  }
  const commit = () => {
    setTouched(true)
    if (enabled && canSave) props.onChange(formatImageResolutionPricing(candidate))
  }

  return (
    <section className='bg-muted/15 space-y-4 rounded-xl border p-4' aria-label={t('Image resolution pricing')}>
      <div className='flex items-start justify-between gap-4'>
        <div className='space-y-1'>
          <h4 className='text-sm font-semibold'>{t('Image resolution pricing')}</h4>
          <p className='text-muted-foreground text-xs leading-5'>{t('Price generated images by their exact returned width × height in pixels. This pricing is independent of per-token, fixed, and expression billing.')}</p>
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Label htmlFor={`resolution-pricing-${props.modelName}`} className='text-xs'>{enabled ? t('On') : t('Off')}</Label>
          <Switch id={`resolution-pricing-${props.modelName}`} aria-label={t('Enable image resolution pricing')} checked={enabled} onCheckedChange={handleEnable} />
        </div>
      </div>
      {enabled && <>
        <div className='max-w-xs space-y-1.5'>
          <Label htmlFor={`fallback-${props.modelName}`}>{t('Fallback price')} ({t('USD per image')})</Label>
          <Input id={`fallback-${props.modelName}`} aria-label={t('Fallback price')} type='number' min='0' max={MAX_IMAGE_PRICE} step='any' inputMode='decimal' placeholder='0.015' value={fallbackPrice} onChange={(event) => updateFallback(event.target.value)} onBlur={commit} aria-invalid={!validation.valid} />
          <FieldDescription>{t('Required for every size not listed below; covers unknown or newly introduced image sizes.')}</FieldDescription>
        </div>
        <div className='space-y-3'>
          <div className='flex items-center justify-between gap-2'><h5 className='text-sm font-medium'>{t('Resolution tiers')}</h5><Button type='button' size='sm' variant='outline' onClick={() => updateTiers([...tiers, blankTier()])}><Plus data-icon='inline-start' />{t('Add tier')}</Button></div>
          {tiers.length === 0 ? <p className='text-muted-foreground rounded-md border border-dashed px-3 py-4 text-center text-xs'>{t('No resolution tiers. The fallback price applies to every returned size.')}</p> : <FieldGroup className='gap-3'>
            {tiers.map((tier, index) => <div key={index} className='grid items-end gap-2 rounded-md border bg-background/70 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'>
              <Field><FieldLabel>{t('Width (px)')}</FieldLabel><Input aria-label={`${t('Width (px)')} ${index + 1}`} type='number' min='1' max='65535' step='1' value={tier.width} onChange={(event) => { const next = [...tiers]; next[index] = { ...tier, width: event.target.value }; updateTiers(next) }} onBlur={commit} /></Field>
              <Field><FieldLabel>{t('Height (px)')}</FieldLabel><Input aria-label={`${t('Height (px)')} ${index + 1}`} type='number' min='1' max='65535' step='1' value={tier.height} onChange={(event) => { const next = [...tiers]; next[index] = { ...tier, height: event.target.value }; updateTiers(next) }} onBlur={commit} /></Field>
              <Field><FieldLabel>{t('Price (USD/image)')}</FieldLabel><Input aria-label={`${t('Price (USD/image)')} ${index + 1}`} type='number' min='0' max={MAX_IMAGE_PRICE} step='any' inputMode='decimal' value={tier.price} placeholder='0.01' onChange={(event) => { const next = [...tiers]; next[index] = { ...tier, price: event.target.value }; updateTiers(next) }} onBlur={commit} /></Field>
              <Button type='button' variant='ghost' size='icon' aria-label={`${t('Remove tier')} ${index + 1}`} onClick={() => { updateTiers(tiers.filter((_, itemIndex) => itemIndex !== index)); commit() }}><Trash2 className='size-4' /></Button>
            </div>)}
          </FieldGroup>}
        </div>
        {!validation.valid && <p role='alert' className='text-destructive text-xs'>{t(validation.error ?? 'Resolution pricing is invalid.')}</p>}
        <div className='bg-background/70 grid gap-3 rounded-lg border p-3 sm:grid-cols-[repeat(3,minmax(0,1fr))]'>
          <Field><FieldLabel>{t('Preview width (px)')}</FieldLabel><Input aria-label={t('Preview width (px)')} type='number' min='1' max='65535' value={sampleWidth} onChange={(event) => setSampleWidth(event.target.value)} /></Field>
          <Field><FieldLabel>{t('Preview height (px)')}</FieldLabel><Input aria-label={t('Preview height (px)')} type='number' min='1' max='65535' value={sampleHeight} onChange={(event) => setSampleHeight(event.target.value)} /></Field>
          <Field><FieldLabel>{t('Preview image count')}</FieldLabel><Input aria-label={t('Preview image count')} type='number' min='1' max={MAX_IMAGE_COUNT} value={sampleCount} onChange={(event) => setSampleCount(event.target.value)} /></Field>
          <div className='text-muted-foreground space-y-1 text-xs sm:col-span-3'>
            {previewValid ? <>
              <p>{t('For {{size}}: {{price}} / image', { size: `${width} × ${height}`, price: `$${formatPricingNumber(unitPrice)}` })}</p>
              <p className='text-foreground text-sm font-medium'>{t('Reserved amount: {{total}} for {{count}} images', { total: `$${formatPricingNumber(reservation)}`, count })}</p>
            </> : <p className='text-destructive'>{t('Enter a valid size and a count between 1 and {{max}}.', { max: MAX_IMAGE_COUNT })}</p>}
            <p>{t('Reservation uses the highest listed or fallback price multiplied by the requested count. Final billing uses the sizes returned by the model.')}</p>
          </div>
        </div>
      </>}
    </section>
  )
}
