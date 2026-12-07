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
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { getImageResolutionPriceEntries } from '../lib/image-resolution-price'
import { formatPerUnitPrice } from '../lib/price'
import type { ImageResolutionPricing } from '../types'

export function ImageResolutionPrices(props: {
  pricing: ImageResolutionPricing
  groupRatio: number
  showRechargePrice: boolean
  priceRate: number
  usdExchangeRate: number
  compact?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const entries = getImageResolutionPriceEntries(
    props.pricing,
    props.compact ?? false
  )

  return (
    <div className={props.className}>
      <dl
        className={cn(
          'text-sm',
          props.compact ? 'flex flex-wrap gap-x-2 gap-y-0.5' : 'space-y-1'
        )}
      >
        {entries.map(({ key, label, price }) => (
          <div
            key={key}
            className={cn(
              'flex items-baseline',
              props.compact ? 'gap-1' : 'justify-between gap-3'
            )}
          >
            <dt className='text-muted-foreground whitespace-nowrap'>
              {label ?? t('Fallback price')}
            </dt>
            <dd className='text-foreground font-mono font-medium whitespace-nowrap tabular-nums'>
              {formatPerUnitPrice(
                price,
                props.groupRatio,
                props.showRechargePrice,
                props.priceRate,
                props.usdExchangeRate
              )}
            </dd>
          </div>
        ))}
      </dl>
      {props.compact ? (
        <p className='text-muted-foreground mt-0.5 text-[10px]'>
          {t('Per image')}
        </p>
      ) : (
        <p className='text-muted-foreground mt-2 text-xs'>
          {t(
            'Each generated image is billed by its actual output dimensions. The fallback price applies when the dimensions have no configured price or cannot be verified.'
          )}
        </p>
      )}
    </div>
  )
}
