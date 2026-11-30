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
import { Cpu, MemoryStick, Radio, Server } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { useServerTelemetry } from '@/features/dashboard/hooks/use-server-telemetry'
import type { ServerTelemetryConnection } from '@/features/dashboard/server-telemetry'
import { cn } from '@/lib/utils'

import { PanelWrapper } from '../ui/panel-wrapper'

const CONNECTION_STYLES: Record<ServerTelemetryConnection, string> = {
  connecting: 'border-primary/20 bg-primary/10 text-primary',
  online:
    'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  reconnecting:
    'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300',
}

function connectionLabel(
  connection: ServerTelemetryConnection,
  t: ReturnType<typeof useTranslation>['t']
) {
  if (connection === 'online') return t('Online')
  if (connection === 'reconnecting') return t('Reconnecting')
  return t('Connecting')
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className='bg-muted/60 rounded-lg px-2.5 py-2'>
      <div className='text-muted-foreground text-[11px]'>{label}</div>
      <div className='mt-1 text-sm font-semibold tabular-nums'>{value}</div>
    </div>
  )
}

export function ServerStatusPanel() {
  const { t } = useTranslation()
  const { snapshot, connection } = useServerTelemetry()
  const load = snapshot?.load ?? { one: 0, five: 0, fifteen: 0 }
  const generatedTime = snapshot
    ? new Date(snapshot.generatedAtEpochSeconds * 1000).toLocaleString([], {
        hour12: false,
      })
    : '—'

  return (
    <PanelWrapper
      title={
        <span className='flex items-center gap-2'>
          <Server className='text-muted-foreground/60 size-4' />
          {t('Server status')}
        </span>
      }
      description={t('Live system telemetry')}
      loading={!snapshot && connection === 'connecting'}
      empty={!snapshot && connection !== 'connecting'}
      emptyMessage={t('No server telemetry available')}
      height='h-[24rem]'
      contentClassName='p-0'
      headerActions={
        <Badge
          variant='outline'
          className={cn('h-6 gap-1.5', CONNECTION_STYLES[connection])}
        >
          <Radio className='size-3' />
          {connectionLabel(connection, t)} · {generatedTime}
        </Badge>
      }
    >
      {snapshot && (
        <div className='grid grid-cols-1 gap-3 p-3 sm:grid-cols-2'>
          <section className='border-border bg-card rounded-xl border p-3'>
            <div className='text-muted-foreground mb-2 flex items-center gap-2 text-xs font-semibold'>
              <Cpu className='size-3.5' />
              {t('CPU usage')}
            </div>
            <div className='text-2xl font-bold tabular-nums'>
              {snapshot.cpu.usagePercent.toFixed(1)}%
            </div>
            <Progress value={snapshot.cpu.usagePercent} className='mt-2' />
          </section>
          <section className='border-border bg-card rounded-xl border p-3'>
            <div className='text-muted-foreground mb-2 flex items-center gap-2 text-xs font-semibold'>
              <MemoryStick className='size-3.5' />
              {t('Memory usage')}
            </div>
            <div className='text-2xl font-bold tabular-nums'>
              {snapshot.memory.usagePercent.toFixed(1)}%
            </div>
            <Progress value={snapshot.memory.usagePercent} className='mt-2' />
          </section>
          <section className='border-border bg-card rounded-xl border p-3 sm:col-span-2'>
            <div className='text-muted-foreground mb-2 text-xs font-semibold'>
              {t('Load average')}
            </div>
            <div className='grid grid-cols-3 gap-2'>
              <Metric label={t('Load 1')} value={load.one.toFixed(2)} />
              <Metric label={t('Load 5')} value={load.five.toFixed(2)} />
              <Metric label={t('Load 15')} value={load.fifteen.toFixed(2)} />
            </div>
          </section>
        </div>
      )}
    </PanelWrapper>
  )
}
