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
import { render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { expect, test } from 'vitest'

import zhCN from '@/i18n/locales/zh.json'

import { DynamicPricingBreakdown } from '../dynamic-pricing-breakdown'

const BASE = '(tier("base", p * 1 + c * 4 + cr * 0.02))'
const WEEKDAYS =
  'request_weekday("Asia/Shanghai") >= 1 && request_weekday("Asia/Shanghai") < 6'

function hours(start: number, end: number): string {
  return `(${WEEKDAYS} && request_hour("Asia/Shanghai") >= ${start} && request_hour("Asia/Shanghai") < ${end} ? 2 : 1)`
}

test('shows the weekday peak schedule and actual rates for both price periods', () => {
  render(
    <DynamicPricingBreakdown
      billingExpr={`${BASE} * ${hours(9, 12)} * ${hours(14, 18)}`}
      compact
    />
  )

  expect(
    screen.getByText(
      'Monday to Friday, 09:00–12:00 and 14:00–18:00 Beijing time, requests are billed at the standard rate (1×). All other times are half price (0.5×).'
    )
  ).toBeInTheDocument()
  const [peak, offPeak] = screen.getAllByRole('row').slice(1)
  expect(peak).toHaveTextContent('Peak price')
  expect(peak).toHaveTextContent('$2.0000')
  expect(peak).toHaveTextContent('$0.0400')
  expect(offPeak).toHaveTextContent('Off-peak price')
  expect(offPeak).toHaveTextContent('$1.0000')
  expect(offPeak).toHaveTextContent('$0.0200')
  expect(screen.queryByText('Conditional multipliers')).not.toBeInTheDocument()
})

test('keeps overlapping times as separate multipliers', () => {
  render(
    <DynamicPricingBreakdown
      billingExpr={`${BASE} * ${hours(9, 14)} * ${hours(12, 18)}`}
    />
  )

  expect(screen.getByText('Conditional multipliers')).toBeInTheDocument()
  expect(screen.queryByText('Peak price')).not.toBeInTheDocument()
})

test('formats the schedule using the Simplified Chinese interface locale', async () => {
  i18next.addResourceBundle('zhCN', 'translation', zhCN.translation)
  await i18next.changeLanguage('zhCN')
  const view = render(
    <DynamicPricingBreakdown
      billingExpr={`${BASE} * ${hours(9, 12)} * ${hours(14, 18)}`}
      compact
    />
  )
  try {
    expect(screen.getByText(/其余时段半价（0\.5×）。/)).toBeInTheDocument()
  } finally {
    view.unmount()
    await i18next.changeLanguage('en')
  }
})
