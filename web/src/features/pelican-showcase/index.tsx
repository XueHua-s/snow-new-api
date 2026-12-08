import { useQuery } from '@tanstack/react-query'
import { Bird, Clock3, Timer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AuthenticatedLayout } from '@/components/layout/components/authenticated-layout'
import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

const families = [
  { id: 'gemini', label: 'Gemini', color: 'bg-blue-500' },
  { id: 'claude', label: 'Claude', color: 'bg-amber-600' },
  { id: 'gpt', label: 'GPT', color: 'bg-emerald-500' },
] as const

type PelicanResult = {
  preview_id: string
  family: (typeof families)[number]['id']
  model: string
  effort?: string
  latency_ms: number
  generated_at: string
}

const effortLabels: Record<NonNullable<PelicanResult['effort']>, string> = {
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Very High',
  max: 'Maximum',
  adaptive: 'Adaptive',
  none: 'None',
}

function PelicanArtwork(props: {
  result: PelicanResult
  label: string
  expanded?: boolean
  paused?: boolean
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [scale, setScale] = useState(0)

  useEffect(() => {
    const element = viewport.current
    if (!element) return

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setScale(Math.min(width / 1024, height / 768))
    })
    resize.observe(element)

    const visibility = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting)
    })
    visibility.observe(element)

    return () => {
      resize.disconnect()
      visibility.disconnect()
    }
  }, [])

  return (
    <div ref={viewport} className='relative h-full w-full overflow-clip'>
      {visible && scale > 0 && !props.paused && (
        <iframe
          className={cn(
            'absolute top-1/2 left-1/2 block origin-top-left border-0',
            !props.expanded && 'pointer-events-none'
          )}
          style={{
            width: 1024,
            height: 768,
            transform: `translate(${-512 * scale}px, ${-384 * scale}px) scale(${scale})`,
          }}
          src={`/api/pelican-showcase/artwork/${props.result.preview_id}`}
          title={props.label}
          sandbox='allow-scripts'
          referrerPolicy='no-referrer'
          tabIndex={props.expanded ? undefined : -1}
          aria-hidden={props.expanded ? undefined : true}
        />
      )}
    </div>
  )
}

function PelicanCard(props: {
  result: PelicanResult
  dateFormat: Intl.DateTimeFormat
  latencyFormat: Intl.NumberFormat
}) {
  const { t } = useTranslation()
  const result = props.result
  const label = `${result.model} · ${t('Pelican artwork preview')}`
  const time = props.dateFormat.format(new Date(result.generated_at))
  const [expanded, setExpanded] = useState(false)

  return (
    <article className='bg-card overflow-hidden rounded-xl border shadow-xs'>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogTrigger
          aria-label={label}
          className='bg-muted/60 hover:bg-muted focus-visible:ring-ring block aspect-[4/3] w-full cursor-zoom-in overflow-hidden border-b p-2 focus-visible:ring-2 focus-visible:ring-inset'
        >
          <PelicanArtwork result={result} label={label} paused={expanded} />
        </DialogTrigger>
        <DialogContent className='sm:max-w-3xl'>
          <DialogTitle>{label}</DialogTitle>
          <div className='bg-muted/60 h-[min(65svh,600px)] rounded-lg p-3'>
            <PelicanArtwork result={result} label={label} expanded />
          </div>
        </DialogContent>
      </Dialog>
      <div className='text-muted-foreground space-y-2 px-3 py-3 text-xs'>
        <div className='flex flex-wrap items-start justify-between gap-x-2 gap-y-1'>
          <span className='text-foreground min-w-0 break-words font-mono text-sm'>
            {result.model}
          </span>
          <span className='bg-muted text-foreground rounded-sm px-1.5 py-0.5'>
            {t('Pelican reasoning effort')}{' '}
            {result.effort ? t(effortLabels[result.effort]) : '—'}
          </span>
        </div>
        <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1'>
          <time
            dateTime={result.generated_at}
            className='inline-flex items-center gap-1.5'
          >
            <Clock3 className='size-3.5' aria-hidden='true' />
            {time} · {t('Beijing time')}
          </time>
          <span className='inline-flex items-center gap-1.5 tabular-nums'>
            <Timer className='size-3.5' aria-hidden='true' />
            {t('Duration')}{' '}
            {props.latencyFormat.format(result.latency_ms / 1000)}
          </span>
        </div>
      </div>
    </article>
  )
}

function PelicanGallery() {
  const { t, i18n } = useTranslation()
  const query = useQuery({
    queryKey: ['pelican-showcase'],
    queryFn: async ({ signal }) => {
      const response = await api.get<{
        success: boolean
        data: PelicanResult[]
      }>('/api/pelican-showcase', { signal })
      return response.data.data
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
  })

  if (query.isPending) {
    return (
      <div
        className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'
        aria-busy='true'
      >
        {families.map((family) => (
          <div
            key={family.id}
            className='bg-muted aspect-[4/3] animate-pulse rounded-xl'
          />
        ))}
      </div>
    )
  }
  if (query.isError && !query.data) {
    return (
      <div className='space-y-3 rounded-xl border px-5 py-8 text-center'>
        <p>{t('Pelican results could not be loaded.')}</p>
        <Button variant='outline' onClick={() => void query.refetch()}>
          {t('Retry')}
        </Button>
      </div>
    )
  }

  const locale = toIntlLocale(i18n.language)
  const dateFormat = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Shanghai',
    hour12: false,
  })
  const latencyFormat = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

  return (
    <div className='space-y-7'>
      {families.map((family) => {
        const results =
          query.data?.filter((result) => result.family === family.id) ?? []
        return (
          <section key={family.id} aria-labelledby={`pelican-${family.id}`}>
            <h2
              id={`pelican-${family.id}`}
              className='mb-3 flex items-center gap-2.5 text-lg font-semibold tracking-tight'
            >
              <span
                className={`size-2 rounded-full ${family.color}`}
                aria-hidden='true'
              />
              {family.label}
            </h2>
            {results.length === 0 ? (
              <p className='text-muted-foreground bg-muted/30 rounded-xl border border-dashed px-4 py-5 text-sm'>
                {t('No Pelican results yet.')}
              </p>
            ) : (
              <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'>
                {results.map((result) => (
                  <PelicanCard
                    key={result.preview_id}
                    result={result}
                    dateFormat={dateFormat}
                    latencyFormat={latencyFormat}
                  />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

export function PelicanShowcase() {
  const { t } = useTranslation()
  const signedIn = useAuthStore((state) =>
    Boolean(state.auth.user && state.auth.accessToken)
  )
  const title = t('Pelican Showcase')

  if (signedIn) {
    return (
      <AuthenticatedLayout>
        <SectionPageLayout>
          <SectionPageLayout.Title>{title}</SectionPageLayout.Title>
          <SectionPageLayout.Content>
            <div className='mx-auto max-w-7xl pt-2'>
              <PelicanGallery />
            </div>
          </SectionPageLayout.Content>
        </SectionPageLayout>
      </AuthenticatedLayout>
    )
  }

  return (
    <main className='mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-14'>
      <h1 className='mb-8 flex items-center gap-3 text-3xl font-semibold tracking-tight'>
        <Bird className='size-7' aria-hidden='true' />
        {title}
      </h1>
      <PelicanGallery />
    </main>
  )
}
