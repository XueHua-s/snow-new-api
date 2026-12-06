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
import { act, renderHook } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { useSubscriptionPayment } from './use-subscription-payment'

const epayMethods = [{ type: 'alipay' }, { type: 'wxpay' }]

test('starts each open dialog on the first configured Epay method', () => {
  const onOpenChange = vi.fn()
  const { result, rerender } = renderHook(useSubscriptionPayment, {
    initialProps: { open: false, plan: null, epayMethods, onOpenChange },
  })
  expect(result.current.selectedEpayMethod).toBe('')

  rerender({ open: true, plan: null, epayMethods, onOpenChange })
  expect(result.current.selectedEpayMethod).toBe('alipay')

  act(() => result.current.setSelectedEpayMethod('wxpay'))
  rerender({ open: true, plan: null, epayMethods: [], onOpenChange })
  expect(result.current.selectedEpayMethod).toBe('wxpay')

  rerender({ open: false, plan: null, epayMethods, onOpenChange })
  expect(result.current.selectedEpayMethod).toBe('')

  rerender({ open: true, plan: null, epayMethods, onOpenChange })
  expect(result.current.selectedEpayMethod).toBe('alipay')
})
