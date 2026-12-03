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

import { Progress } from '@/components/ui/progress'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { ApiKey } from '../types'
import { UnlimitedQuotaBadge } from './api-keys-cells'

function getQuotaProgressColor(percentage: number): string {
  if (percentage <= 10) return '[&_[data-slot=progress-indicator]]:bg-rose-500'
  if (percentage <= 30) return '[&_[data-slot=progress-indicator]]:bg-amber-500'
  return '[&_[data-slot=progress-indicator]]:bg-emerald-500'
}

export function ApiKeyQuotaCell({ apiKey }: { apiKey: ApiKey }) {
  const { t } = useTranslation()
  if (apiKey.unlimited_quota) {
    return <UnlimitedQuotaBadge used={apiKey.used_quota} />
  }

  const used = apiKey.used_quota
  const remaining = apiKey.remain_quota
  const total = used + remaining
  const percentage = total > 0 ? (remaining / total) * 100 : 0

  return (
    <Tooltip>
      <TooltipTrigger render={<div className='w-[150px] space-y-1' />}>
        <div className='flex justify-between text-xs'>
          <span className='font-medium tabular-nums'>
            {formatQuota(remaining)}
          </span>
          <span className='text-muted-foreground tabular-nums'>
            {formatQuota(total)}
          </span>
        </div>
        <Progress
          value={percentage}
          className={cn('h-1.5', getQuotaProgressColor(percentage))}
        />
      </TooltipTrigger>
      <TooltipContent>
        <div className='space-y-1 text-xs'>
          <div>
            {t('Used:')} {formatQuota(used)}
          </div>
          <div>
            {t('Remaining:')} {formatQuota(remaining)} ({percentage.toFixed(1)}
            %)
          </div>
          <div>
            {t('Total:')} {formatQuota(total)}
          </div>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
