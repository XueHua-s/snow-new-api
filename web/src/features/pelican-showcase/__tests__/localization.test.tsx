import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import i18n from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { describe, expect, it } from 'vitest'

import { PelicanShowcase } from '..'

describe('Pelican showcase localization', () => {
  it.each([
    ['zhCN', 'zh-CN'],
    ['zhTW', 'zh-TW'],
  ])('formats result metadata for %s', async (language, locale) => {
    const translations = i18n.createInstance()
    await translations.init({ lng: language, resources: { [language]: {} } })
    const client = new QueryClient({
      defaultOptions: { queries: { gcTime: 0 } },
    })
    const generatedAt = '2026-12-08T00:00:00Z'
    client.setQueryData(['pelican-showcase'], [
      {
        preview_id: '36fc023f07c80ea224d07ba5e947b7638',
        family: 'gpt',
        latency_ms: 1250,
        generated_at: generatedAt,
      },
    ])

    render(
      <I18nextProvider i18n={translations}>
        <QueryClientProvider client={client}>
          <PelicanShowcase />
        </QueryClientProvider>
      </I18nextProvider>
    )

    const date = new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(generatedAt))
    const latency = new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'second',
      maximumFractionDigits: 1,
    }).format(1.25)
    expect(screen.getByText(date)).toHaveAttribute('datetime', generatedAt)
    expect(screen.getByText(latency)).toBeVisible()
  })
})
