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

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

import {
  MATCH_CONTAINS,
  MATCH_EQ,
  MATCH_EXISTS,
  MATCH_GTE,
  MATCH_LT,
  MATCH_RANGE,
  SOURCE_TIME,
  type RequestCondition,
  type RequestRuleGroup,
} from '../lib/billing-rule-types'

const TIME_FUNC_LABELS: Record<string, string> = {
  hour: 'Hour',
  request_hour: 'Hour',
  minute: 'Minute',
  weekday: 'Weekday',
  request_weekday: 'Weekday',
  month: 'Month',
  day: 'Day',
}

function describeCondition(
  cond: RequestCondition,
  t: (key: string) => string
): string {
  if (cond.source === SOURCE_TIME) {
    const fn = t(TIME_FUNC_LABELS[cond.timeFunc] || cond.timeFunc)
    const tz = cond.timezone || 'UTC'
    if (cond.mode === MATCH_RANGE) {
      return `${fn} ${cond.rangeStart}:00~${cond.rangeEnd}:00 (${tz})`
    }
    const opMap: Record<string, string> = {
      [MATCH_EQ]: '=',
      [MATCH_GTE]: '≥',
      [MATCH_LT]: '<',
    }
    return `${fn} ${opMap[cond.mode] || '='} ${cond.value} (${tz})`
  }
  const src = cond.source === 'header' ? t('Header') : t('Body param')
  const path = cond.path || ''
  if (cond.mode === MATCH_EXISTS) return `${src} ${path} ${t('Exists')}`
  if (cond.mode === MATCH_CONTAINS) {
    return `${src} ${path} ${t('Contains')} "${cond.value}"`
  }
  const opMap: Record<string, string> = {
    eq: '=',
    gt: '>',
    gte: '≥',
    lt: '<',
    lte: '≤',
  }
  return `${src} ${path} ${opMap[cond.mode] || '='} ${cond.value}`
}

function describeGroup(
  group: RequestRuleGroup,
  t: (key: string) => string
): string {
  const description = (group.conditions || [])
    .map((condition) => describeCondition(condition, t))
    .join(' && ')
  return description || group.conditionText || ''
}

export function PricingRequestRules({
  groups,
  compact,
}: {
  groups: RequestRuleGroup[]
  compact: boolean
}) {
  const { t } = useTranslation()
  const occurrences = new Map<string, number>()
  return (
    <div>
      <div
        className={
          compact
            ? 'text-muted-foreground mb-1.5 text-xs font-medium'
            : 'text-foreground mb-2 text-sm font-semibold'
        }
      >
        {t('Conditional multipliers')}
      </div>
      <ul className='space-y-1.5'>
        {groups.map((group) => {
          const conditionKey =
            group.conditionText || JSON.stringify(group.conditions)
          const ruleKey = `${conditionKey}:${group.multiplier}`
          const occurrence = occurrences.get(ruleKey) ?? 0
          occurrences.set(ruleKey, occurrence + 1)
          const isMatched = group.matched === true
          return (
            <li
              key={`${ruleKey}:${occurrence}`}
              className={cn(
                'bg-muted/50 flex items-center justify-between gap-3 rounded-md border border-transparent px-3 py-2',
                isMatched && 'border-emerald-500/40 bg-emerald-500/10'
              )}
            >
              <span
                className={cn(
                  'text-foreground break-all',
                  compact ? 'text-xs' : 'text-sm'
                )}
              >
                {describeGroup(group, t)}
              </span>
              <Badge
                variant='secondary'
                className={cn(
                  'shrink-0 bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300',
                  isMatched &&
                    'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                )}
              >
                {group.multiplier}x{isMatched && ` · ${t('Matched')}`}
              </Badge>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
