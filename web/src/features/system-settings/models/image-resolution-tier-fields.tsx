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
import { Trash2 } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import {
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_PRICE,
  type ImageResolutionDraftTier,
} from './image-resolution-pricing'

type Props = {
  tier: ImageResolutionDraftTier
  index: number
  onChange: (tier: ImageResolutionDraftTier) => void
  onRemove: () => void
}

export function ImageResolutionTierFields({
  tier,
  index,
  onChange,
  onRemove,
}: Props) {
  const { t } = useTranslation()
  const id = useId()
  const fields = [
    {
      key: 'width',
      label: t('Width (px)'),
      min: 1,
      max: MAX_IMAGE_DIMENSION,
      step: 1,
    },
    {
      key: 'height',
      label: t('Height (px)'),
      min: 1,
      max: MAX_IMAGE_DIMENSION,
      step: 1,
    },
    {
      key: 'price',
      label: t('Price (USD/image)'),
      min: 0,
      max: MAX_IMAGE_PRICE,
      step: 'any',
    },
  ] as const

  return (
    <div className='bg-background/70 grid items-end gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]'>
      {fields.map(({ key, label, min, max, step }) => (
        <Field key={key}>
          <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
          <Input
            id={`${id}-${key}`}
            aria-label={`${label} ${index + 1}`}
            type='number'
            min={min}
            max={max}
            step={step}
            value={tier[key]}
            onChange={(event) =>
              onChange({ ...tier, [key]: event.target.value })
            }
          />
        </Field>
      ))}
      <Button
        type='button'
        variant='ghost'
        size='icon'
        aria-label={`${t('Remove tier')} ${index + 1}`}
        onClick={onRemove}
      >
        <Trash2 className='size-4' />
      </Button>
    </div>
  )
}
