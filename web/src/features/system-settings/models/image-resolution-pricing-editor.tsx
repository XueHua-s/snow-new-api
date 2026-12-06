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
import { Plus } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { FieldDescription, FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

import {
  MAX_IMAGE_PRICE,
  resolveImagePricingDraft,
  type ImageResolutionDraft,
} from './image-resolution-pricing'
import { ImageResolutionPricingPreview } from './image-resolution-pricing-preview'
import { ImageResolutionTierFields } from './image-resolution-tier-fields'

type Props = {
  draft: ImageResolutionDraft
  onChange: (draft: ImageResolutionDraft) => void
}

export function ImageResolutionPricingEditor({ draft, onChange }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const { enabled, fallbackPrice, tiers } = draft
  const validation = resolveImagePricingDraft(draft)

  return (
    <section
      className='bg-muted/15 space-y-4 rounded-xl border p-4'
      aria-label={t('Image resolution pricing')}
    >
      <div className='flex items-start justify-between gap-4'>
        <div className='space-y-1'>
          <h4 className='text-sm font-semibold'>
            {t('Image resolution pricing')}
          </h4>
          <p className='text-muted-foreground text-xs leading-5'>
            {t(
              'Price generated images by their exact returned width × height in pixels. This pricing is independent of per-token, fixed, and expression billing.'
            )}
          </p>
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <Label htmlFor={`${id}-enabled`} className='text-xs'>
            {enabled ? t('Enabled') : t('Disabled')}
          </Label>
          <Switch
            id={`${id}-enabled`}
            aria-label={t('Enable image resolution pricing')}
            checked={enabled}
            onCheckedChange={(checked) =>
              onChange({ ...draft, enabled: checked })
            }
          />
        </div>
      </div>
      {enabled && (
        <>
          <div className='max-w-xs space-y-1.5'>
            <Label htmlFor={`${id}-fallback`}>
              {t('Fallback price')} ({t('USD per image')})
            </Label>
            <Input
              id={`${id}-fallback`}
              type='number'
              min='0'
              max={MAX_IMAGE_PRICE}
              step='any'
              inputMode='decimal'
              placeholder='0.015'
              value={fallbackPrice}
              onChange={(event) =>
                onChange({ ...draft, fallbackPrice: event.target.value })
              }
              aria-describedby={`${id}-fallback-description`}
            />
            <FieldDescription id={`${id}-fallback-description`}>
              {t(
                'Required for every size not listed below; covers unknown or newly introduced image sizes.'
              )}
            </FieldDescription>
          </div>
          <div className='space-y-3'>
            <div className='flex items-center justify-between gap-2'>
              <h5 className='text-sm font-medium'>{t('Resolution tiers')}</h5>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() =>
                  onChange({
                    ...draft,
                    tiers: [
                      ...tiers,
                      {
                        id: (tiers.at(-1)?.id ?? -1) + 1,
                        width: '',
                        height: '',
                        price: '',
                      },
                    ],
                  })
                }
              >
                <Plus data-icon='inline-start' />
                {t('Add tier')}
              </Button>
            </div>
            {tiers.length === 0 ? (
              <p className='text-muted-foreground rounded-md border border-dashed px-3 py-4 text-center text-xs'>
                {t(
                  'No resolution tiers. The fallback price applies to every returned size.'
                )}
              </p>
            ) : (
              <FieldGroup className='gap-3'>
                {tiers.map((tier, index) => (
                  <ImageResolutionTierFields
                    key={tier.id}
                    tier={tier}
                    index={index}
                    onChange={(nextTier) =>
                      onChange({
                        ...draft,
                        tiers: tiers.map((item, itemIndex) =>
                          itemIndex === index ? nextTier : item
                        ),
                      })
                    }
                    onRemove={() =>
                      onChange({
                        ...draft,
                        tiers: tiers.filter(
                          (_, itemIndex) => itemIndex !== index
                        ),
                      })
                    }
                  />
                ))}
              </FieldGroup>
            )}
          </div>
          {!validation.valid && (
            <p role='alert' className='text-destructive text-xs'>
              {t(validation.error)}
            </p>
          )}
          <ImageResolutionPricingPreview
            pricing={validation.valid ? validation.pricing : undefined}
          />
        </>
      )}
    </section>
  )
}
