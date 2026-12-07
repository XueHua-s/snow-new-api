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
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { GroupBadge } from '@/components/group-badge'

import { StaticDataTable } from '../../../components/data-table/static/static-data-table'
import { getBillingExpression } from '../lib/dynamic-price'
import {
  getAvailableGroups,
  getConfiguredGroupRatio,
  isTokenBasedModel,
} from '../lib/model-helpers'
import { formatFixedPrice, formatGroupPrice } from '../lib/price'
import type { PriceType, PricingModel, TokenUnit } from '../types'
import { DynamicPricingBreakdown } from './dynamic-pricing-breakdown'
import { ImageResolutionPrices } from './image-resolution-prices'
import { SectionTitle } from './model-detail-section-title'

// ----------------------------------------------------------------------------
// Auto group chain (used inside group pricing section)
// ----------------------------------------------------------------------------

function AutoGroupChain(props: { model: PricingModel; autoGroups: string[] }) {
  const { t } = useTranslation()
  const modelEnableGroups = Array.isArray(props.model.enable_groups)
    ? props.model.enable_groups
    : []
  const autoChain = props.autoGroups.filter((g) =>
    modelEnableGroups.includes(g)
  )

  if (autoChain.length === 0) return null

  return (
    <div className='text-muted-foreground mb-3 flex flex-wrap items-center gap-1 text-xs'>
      <span className='font-medium'>{t('Auto Group Chain')}</span>
      <span className='text-muted-foreground/40'>→</span>
      {autoChain.map((g, idx) => (
        <span key={g} className='flex items-center gap-1'>
          <GroupBadge group={g} size='sm' />
          {idx < autoChain.length - 1 && (
            <span className='text-muted-foreground/40'>→</span>
          )}
        </span>
      ))}
    </div>
  )
}

export function GroupPricingSection(props: {
  model: PricingModel
  groupRatio: Record<string, number>
  usableGroup: Record<string, { desc: string; ratio: number }>
  autoGroups: string[]
  priceRate: number
  usdExchangeRate: number
  tokenUnit: TokenUnit
  showRechargePrice?: boolean
}) {
  const { t } = useTranslation()
  const showRechargePrice = props.showRechargePrice ?? false

  const availableGroups = useMemo(
    () => getAvailableGroups(props.model, props.usableGroup || {}),
    [props.model, props.usableGroup]
  )

  const resolutionPricing = props.model.image_resolution_price
  const isTokenBased = !resolutionPricing && isTokenBasedModel(props.model)
  const tokenUnitLabel = props.tokenUnit === 'K' ? '1K' : '1M'

  const extraPriceTypes = useMemo(() => {
    const types: { label: string; type: PriceType }[] = []
    if (props.model.cache_ratio != null) {
      types.push({ label: t('Cache'), type: 'cache' })
    }
    if (props.model.create_cache_ratio != null) {
      types.push({ label: t('Cache Write'), type: 'create_cache' })
    }
    if (props.model.image_ratio != null) {
      types.push({ label: t('Image'), type: 'image' })
    }
    if (props.model.audio_ratio != null) {
      types.push({ label: t('Audio In'), type: 'audio_input' })
    }
    if (
      props.model.audio_ratio != null &&
      props.model.audio_completion_ratio != null
    ) {
      types.push({ label: t('Audio Out'), type: 'audio_output' })
    }
    return types
  }, [props.model, t])

  if (availableGroups.length === 0) {
    return (
      <section>
        <SectionTitle>{t('Pricing by Group')}</SectionTitle>
        <AutoGroupChain model={props.model} autoGroups={props.autoGroups} />
        <p className='text-muted-foreground text-sm'>
          {t(
            'This model is not available in any group, or no group pricing information is configured.'
          )}
        </p>
      </section>
    )
  }

  const thClass =
    'text-muted-foreground py-2 text-[10px] font-medium tracking-wider uppercase'

  const dynamicGroups = availableGroups.flatMap((group) => {
    if (resolutionPricing) return []
    const expression = getBillingExpression(props.model, group)
    return expression ? [{ group, expression }] : []
  })
  const fixedRateGroups = availableGroups.filter(
    (group) => resolutionPricing || !getBillingExpression(props.model, group)
  )

  const renderGroupPrice = (group: string, type: PriceType) =>
    formatGroupPrice(
      props.model,
      group,
      type,
      props.tokenUnit,
      showRechargePrice,
      props.priceRate,
      props.usdExchangeRate,
      props.groupRatio
    )
  const renderFixedGroupPrice = (group: string) =>
    resolutionPricing ? (
      <ImageResolutionPrices
        pricing={resolutionPricing}
        groupRatio={getConfiguredGroupRatio(props.groupRatio, group)}
        showRechargePrice={showRechargePrice}
        priceRate={props.priceRate}
        usdExchangeRate={props.usdExchangeRate}
      />
    ) : (
      formatFixedPrice(
        props.model,
        group,
        showRechargePrice,
        props.priceRate,
        props.usdExchangeRate,
        props.groupRatio
      )
    )

  return (
    <section>
      <SectionTitle>{t('Pricing by Group')}</SectionTitle>
      <AutoGroupChain model={props.model} autoGroups={props.autoGroups} />
      {dynamicGroups.map(({ group, expression }) => {
        const ratio = getConfiguredGroupRatio(props.groupRatio, group)
        return (
          <div key={group} className='mb-3 rounded-lg border p-3'>
            <div className='mb-2 flex items-center justify-between gap-3'>
              <GroupBadge group={group} size='sm' />
              <span className='text-muted-foreground font-mono text-xs'>
                {ratio}x
              </span>
            </div>
            <DynamicPricingBreakdown
              billingExpr={expression}
              compact
              priceOptions={{
                tokenUnit: props.tokenUnit,
                showRechargePrice,
                priceRate: props.priceRate,
                usdExchangeRate: props.usdExchangeRate,
                groupRatioMultiplier: ratio,
              }}
            />
          </div>
        )
      })}
      {fixedRateGroups.length > 0 && (
        <StaticDataTable
          className='-mx-4 rounded-none border-0 sm:mx-0'
          tableClassName='text-sm'
          headerRowClassName='hover:bg-transparent'
          data={fixedRateGroups}
          getRowKey={(group) => group}
          columns={[
            {
              id: 'group',
              header: t('Group'),
              className: thClass,
              cellClassName: 'py-2.5',
              cell: (group) => <GroupBadge group={group} size='sm' />,
            },
            {
              id: 'ratio',
              header: t('Ratio'),
              className: thClass,
              cellClassName: 'text-muted-foreground py-2.5 font-mono',
              cell: (group) =>
                `${getConfiguredGroupRatio(props.groupRatio, group)}x`,
            },
            ...(isTokenBased
              ? [
                  {
                    id: 'input',
                    header: t('Input'),
                    className: `${thClass} text-right`,
                    cellClassName: 'py-2.5 text-right font-mono',
                    cell: (group: string) => renderGroupPrice(group, 'input'),
                  },
                  {
                    id: 'output',
                    header: t('Output'),
                    className: `${thClass} text-right`,
                    cellClassName: 'py-2.5 text-right font-mono',
                    cell: (group: string) => renderGroupPrice(group, 'output'),
                  },
                  ...extraPriceTypes.map((ep) => ({
                    id: ep.type,
                    header: ep.label,
                    className: `${thClass} text-right`,
                    cellClassName: 'py-2.5 text-right font-mono',
                    cell: (group: string) => renderGroupPrice(group, ep.type),
                  })),
                ]
              : [
                  {
                    id: 'price',
                    header: t('Price'),
                    className: `${thClass} text-right`,
                    cellClassName: 'py-2.5 text-right font-mono',
                    cell: renderFixedGroupPrice,
                  },
                ]),
          ]}
        />
      )}
      <div className='-mx-4 sm:mx-0'>
        {isTokenBased && (
          <p className='text-muted-foreground/40 mt-1.5 px-4 text-[10px] sm:px-0'>
            {t('Prices shown per')} {tokenUnitLabel} tokens
          </p>
        )}
      </div>
    </section>
  )
}
