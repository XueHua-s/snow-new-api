import { useQuery } from '@tanstack/react-query'
import { Bird, Clock3, ImageOff, Timer } from 'lucide-react'
import { useState } from 'react'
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
import { useAuthStore } from '@/stores/auth-store'

const families = [
  { id: 'gemini', label: 'Gemini', color: 'bg-blue-500' },
  { id: 'claude', label: 'Claude', color: 'bg-amber-600' },
  { id: 'gpt', label: 'GPT', color: 'bg-emerald-500' },
] as const

type PelicanResult = {
  preview_id: string
  family: (typeof families)[number]['id']
  effort?: string
  latency_ms: number
  generated_at: string
}

function PelicanArtwork(props: { result: PelicanResult; label: string }) {
  const { t } = useTranslation()
  const [unavailable, setUnavailable] = useState(false)

  if (unavailable) {
    return (
      <span className='text-muted-foreground flex h-full items-center justify-center gap-2 text-sm'>
        <ImageOff className='size-4' />
        {t('Pelican preview unavailable')}
      </span>
    )
  }

  return (
    <img
      className='h-full w-full object-contain'
      src={`/api/pelican-showcase/preview/${props.result.preview_id}`}
      alt={props.label}
      referrerPolicy='no-referrer'
      loading='lazy'
      onError={() => setUnavailable(true)}
    />
  )
}

function PelicanCard(props: {
  result: PelicanResult
  family: string
  dateFormat: Intl.DateTimeFormat
  latencyFormat: Intl.NumberFormat
}) {
  const { t } = useTranslation()
  const result = props.result
  const label = `${props.family} · ${t('Pelican artwork preview')}`
  const time = props.dateFormat.format(new Date(result.generated_at))

  return (
    <article className='bg-card overflow-hidden rounded-xl border shadow-xs'>
      <Dialog>
        <DialogTrigger
          aria-label={label}
          className='bg-muted/60 hover:bg-muted focus-visible:ring-ring block aspect-[4/3] w-full cursor-zoom-in overflow-hidden border-b p-2 focus-visible:ring-2 focus-visible:ring-inset'
        >
          <PelicanArtwork result={result} label={label} />
        </DialogTrigger>
        <DialogContent className='sm:max-w-3xl'>
          <DialogTitle>{label}</DialogTitle>
          <div className='bg-muted/60 h-[min(65svh,600px)] rounded-lg p-3'>
            <PelicanArtwork result={result} label={label} />
          </div>
        </DialogContent>
      </Dialog>
      <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 text-xs'>
        <time
          dateTime={result.generated_at}
          className='inline-flex items-center gap-1.5'
        >
          <Clock3 className='size-3.5' aria-hidden='true' />
          {time}
        </time>
        <span className='inline-flex items-center gap-1.5 tabular-nums'>
          <Timer className='size-3.5' aria-hidden='true' />
          {props.latencyFormat.format(result.latency_ms / 1000)}
        </span>
        {result.effort && (
          <span className='bg-muted text-foreground ms-auto rounded-sm px-1.5 py-0.5 font-mono'>
            {result.effort}
          </span>
        )}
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
  })
  const latencyFormat = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'second',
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
                    family={family.label}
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
