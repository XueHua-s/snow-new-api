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
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import {
  getImageResolutionPreview,
  MAX_IMAGE_COUNT,
  MAX_IMAGE_DIMENSION,
  type ImageResolutionPricing,
} from './image-resolution-pricing'
import { formatPricingNumber } from './pricing-format'

export function ImageResolutionPricingPreview({
  pricing,
}: {
  pricing?: ImageResolutionPricing
}) {
  const { t } = useTranslation()
  const id = useId()
  const [width, setWidth] = useState('1024')
  const [height, setHeight] = useState('1024')
  const [count, setCount] = useState('1')
  const fields = [
    {
      key: 'width',
      label: t('Preview width (px)'),
      max: MAX_IMAGE_DIMENSION,
      value: width,
      onChange: setWidth,
    },
    {
      key: 'height',
      label: t('Preview height (px)'),
      max: MAX_IMAGE_DIMENSION,
      value: height,
      onChange: setHeight,
    },
    {
      key: 'count',
      label: t('Preview image count'),
      max: MAX_IMAGE_COUNT,
      value: count,
      onChange: setCount,
    },
  ]
  const preview = pricing
    ? getImageResolutionPreview(
        pricing,
        Number(width),
        Number(height),
        Number(count)
      )
    : null

  return (
    <div className='bg-background/70 grid gap-3 rounded-lg border p-3 sm:grid-cols-[repeat(3,minmax(0,1fr))]'>
      {fields.map(({ key, label, max, value, onChange }) => (
        <Field key={key}>
          <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
          <Input
            id={`${id}-${key}`}
            type='number'
            min='1'
            max={max}
            step='1'
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
      ))}
      <div
        className='text-muted-foreground space-y-1 text-xs sm:col-span-3'
        aria-live='polite'
      >
        {preview && (
          <>
            <p>
              {t('For {{size}}: {{price}} / image', {
                size: `${width} × ${height}`,
                price: `$${formatPricingNumber(preview.unitPrice)}`,
              })}
            </p>
            <p className='text-foreground text-sm font-medium'>
              {t('Estimated charge: {{total}} for {{count}} images', {
                total: `$${formatPricingNumber(preview.total)}`,
                count: Number(count),
              })}
            </p>
            <p>
              {t('Reserved amount: {{total}} for {{count}} images', {
                total: `$${formatPricingNumber(preview.reservation)}`,
                count: Number(count),
              })}
            </p>
          </>
        )}
        {pricing && !preview && (
          <p className='text-destructive'>
            {t('Enter a valid size and a count between 1 and {{max}}.', {
              max: MAX_IMAGE_COUNT,
            })}
          </p>
        )}
        <p>
          {t(
            'Reservation uses the highest listed or fallback price multiplied by the requested count. Final billing uses the sizes returned by the model.'
          )}
        </p>
      </div>
    </div>
  )
}
