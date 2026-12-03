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
import { runInNewContext } from 'node:vm'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { apiKeySchema } from '../../types'
import { useApiKeysColumns } from '../api-keys-columns'
import { ApiKeysDialogs } from '../api-keys-dialogs'
import { ApiKeysProvider, useApiKeys } from '../api-keys-provider'

const keys = [
  apiKeySchema.parse({
    id: 1,
    name: 'Balance test',
    key: 'fixt****',
    status: 1,
    remain_quota: 500000,
    used_quota: 0,
    unlimited_quota: false,
    expired_time: -1,
    created_time: 1,
    accessed_time: 1,
    group: 'default',
    model_limits_enabled: false,
  }),
]

function ApiKeyImport() {
  useApiKeys()
  const columns = useApiKeysColumns(0)
  const table = useReactTable({
    data: keys,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })
  const actions = table
    .getRowModel()
    .rows[0].getAllCells()
    .find((cell) => cell.column.id === 'actions')
  if (!actions) throw new Error('API key actions are missing')

  return (
    <>
      {flexRender(actions.column.columnDef.cell, actions.getContext())}
      <ApiKeysDialogs />
    </>
  )
}

afterEach(() => {
  window.localStorage.removeItem('status')
})

test('opens CC Switch on the first menu visit and imports an enabled Codex balance query', async () => {
  const status = { server_address: 'https://relay.example.com' }
  window.localStorage.setItem('status', JSON.stringify(status))
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const user = userEvent.setup()
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: { key: 'fixtureApiKey' } },
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: { success: true, data: url === '/api/status' ? status : {} },
  }))
  const queryClient = new QueryClient()
  queryClient.setQueryData(['user-models-ccswitch'], {
    success: true,
    data: ['test-codex-model'],
  })
  render(
    <QueryClientProvider client={queryClient}>
      <ApiKeysProvider>
        <ApiKeyImport />
      </ApiKeysProvider>
    </QueryClientProvider>
  )

  await user.click(screen.getByRole('button', { name: 'Open menu' }))
  await user.click(await screen.findByRole('menuitem', { name: 'CC Switch' }))
  await user.click(screen.getByRole('radio', { name: 'Codex' }))
  const name = screen.getByRole('textbox', { name: 'Name' })
  await user.clear(name)
  await user.type(name, 'Renamed Codex')
  await user.click(screen.getByPlaceholderText('Select or enter model name'))
  await user.click(screen.getByRole('option', { name: 'test-codex-model' }))
  await user.click(screen.getByRole('button', { name: 'Open CC Switch' }))

  expect(open).toHaveBeenCalledTimes(1)
  const params = new URL(String(open.mock.calls[0][0])).searchParams
  expect(params.get('endpoint')).toBe('https://relay.example.com/v1')
  expect(params.get('name')).toBe('Renamed Codex')
  expect(params.get('model')).toBe('test-codex-model')
  expect(params.get('usageEnabled')).toBe('true')
  expect(params.get('usageBaseUrl')).toBe(window.location.origin)

  const source = atob(params.get('usageScript') ?? '')
    .replaceAll('{{baseUrl}}', params.get('usageBaseUrl') ?? '')
    .replaceAll('{{apiKey}}', params.get('apiKey') ?? '')
  const script = runInNewContext(source) as {
    request: { url: string; method: string; headers: Record<string, string> }
    extractor: (response: unknown) => unknown
  }
  expect(script.request).toEqual({
    url: `${window.location.origin}/api/usage/token/balance`,
    method: 'GET',
    headers: { Authorization: 'Bearer sk-fixtureApiKey' },
  })
  expect(
    script.extractor({ success: true, data: { remaining: 0, unit: 'USD' } })
  ).toEqual({ isValid: true, remaining: 0, unit: 'USD' })
  expect(
    script.extractor({ success: false, message: 'Invalid token' })
  ).toEqual({ isValid: false, invalidMessage: 'Invalid token' })
})
