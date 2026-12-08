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
        model: 'gpt-6.2-sol',
        effort: 'xhigh',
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

    const latency = new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'second',
      maximumFractionDigits: 1,
    }).format(1.25)
    expect(screen.getByRole('time')).toHaveAttribute('datetime', generatedAt)
    expect(screen.getByRole('time')).toHaveTextContent('08:00')
    expect(screen.getByRole('article')).toHaveTextContent(latency.slice(0, 3))
    expect(screen.getByText('gpt-6.2-sol')).toBeVisible()
    expect(screen.getByText(/极高|極高|Very High/)).toBeVisible()
    expect(screen.getByText(/北京时间|北京時間|Beijing time/)).toBeVisible()
    expect(screen.getByText(/耗时|Duration/)).toBeVisible()
    expect(screen.getByTitle(/gpt-6.2-sol/)).toHaveAttribute(
      'sandbox',
      'allow-scripts'
    )
  })
})
