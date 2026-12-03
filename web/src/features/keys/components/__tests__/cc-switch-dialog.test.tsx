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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toaster } from 'sonner'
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
  // The production table also subscribes to the provider. Keep that subscription
  // so a key request re-renders the column definitions while the menu is open.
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

const originalAdapter = api.defaults.adapter

afterEach(() => {
  api.defaults.adapter = originalAdapter
  window.localStorage.removeItem('status')
})

function renderApiKeyImport(serverAddress: string) {
  let completeKeyRequest = () => {}
  const keyResponse = new Promise<void>((resolve) => {
    completeKeyRequest = resolve
  })
  const status = { server_address: serverAddress }
  api.defaults.adapter = async (config) => {
    let data: unknown
    switch (`${config.method} ${config.url}`) {
      case 'get /api/status':
        data = status
        break
      case 'post /api/token/1/key':
        await keyResponse
        data = { key: 'fixtureApiKey' }
        break
      case 'get /api/user/models':
        data = ['test-codex-model']
        break
      case 'get /api/user/self/groups':
        data = {}
        break
      default:
        throw new Error(`Unexpected request: ${config.method} ${config.url}`)
    }
    return {
      data: { success: true, data },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }
  const queryClient = new QueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <ApiKeysProvider>
        <ApiKeyImport />
        <Toaster />
      </ApiKeysProvider>
    </QueryClientProvider>
  )

  return completeKeyRequest
}

async function openImportDialog(
  user: ReturnType<typeof userEvent.setup>,
  completeKeyRequest: () => void
) {
  await user.click(screen.getByRole('button', { name: 'Open menu' }))
  await user.click(await screen.findByRole('menuitem', { name: 'CC Switch' }))
  expect(
    screen.queryByRole('dialog', { name: 'Import to CC Switch' })
  ).not.toBeInTheDocument()
  completeKeyRequest()
  await screen.findByRole('dialog', { name: 'Import to CC Switch' })
}

async function chooseModel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: 'Primary Model' }))
  await user.click(
    await screen.findByRole('option', { name: 'test-codex-model' })
  )
}

test('imports a Codex provider from the first API key menu visit while the key is still loading', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const user = userEvent.setup()
  const completeKeyRequest = renderApiKeyImport(
    'https://relay.example.com/gateway/v1/'
  )
  await openImportDialog(user, completeKeyRequest)
  await user.click(screen.getByRole('radio', { name: 'Codex' }))
  const name = screen.getByRole('textbox', { name: 'Name' })
  await user.clear(name)
  await user.type(name, 'Renamed Codex')
  await chooseModel(user)
  await user.click(screen.getByRole('button', { name: 'Open CC Switch' }))

  expect(open).toHaveBeenCalledTimes(1)
  const link = new URL(String(open.mock.calls[0][0]))
  expect(link.protocol).toBe('ccswitch:')
  expect(link.searchParams.get('endpoint')).toBe(
    'https://relay.example.com/gateway/v1'
  )
  expect(link.searchParams.get('usageBaseUrl')).toBe(window.location.origin)
  expect(link.searchParams.get('name')).toBe('Renamed Codex')
  expect(link.searchParams.get('model')).toBe('test-codex-model')
})

test('shows an invalid server address and keeps the import dialog open', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const user = userEvent.setup()
  const completeKeyRequest = renderApiKeyImport('relay.example.com/gateway')
  await openImportDialog(user, completeKeyRequest)
  await user.click(screen.getByRole('radio', { name: 'Codex' }))
  await chooseModel(user)
  await user.click(screen.getByRole('button', { name: 'Open CC Switch' }))

  expect(screen.getByRole('alert')).toHaveTextContent(
    'Provide a valid URL starting with http:// or https://'
  )
  expect(
    screen.getByRole('dialog', { name: 'Import to CC Switch' })
  ).toBeVisible()
  expect(open).not.toHaveBeenCalled()
})

test('imports a custom Codex model with surrounding spaces removed', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const user = userEvent.setup()
  const completeKeyRequest = renderApiKeyImport('https://relay.example.com')
  await openImportDialog(user, completeKeyRequest)
  await user.click(screen.getByRole('radio', { name: 'Codex' }))
  await user.type(
    screen.getByRole('combobox', { name: 'Primary Model' }),
    '  team/custom model+tools  '
  )
  await user.click(screen.getByRole('button', { name: 'Open CC Switch' }))

  expect(open).toHaveBeenCalledTimes(1)
  const link = new URL(String(open.mock.calls[0][0]))
  expect(link.searchParams.get('model')).toBe('team/custom model+tools')
})

test('omits a blank Claude override and imports trimmed custom overrides', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const user = userEvent.setup()
  const completeKeyRequest = renderApiKeyImport('https://relay.example.com')
  await openImportDialog(user, completeKeyRequest)
  await chooseModel(user)
  await user.type(
    screen.getByRole('combobox', { name: 'Haiku Model' }),
    '  team/fast  '
  )
  await user.type(screen.getByRole('combobox', { name: 'Sonnet Model' }), '  ')
  await user.type(
    screen.getByRole('combobox', { name: 'Opus Model' }),
    '  team/large  '
  )
  await user.click(screen.getByRole('button', { name: 'Open CC Switch' }))

  expect(open).toHaveBeenCalledTimes(1)
  const { searchParams } = new URL(String(open.mock.calls[0][0]))
  expect(searchParams.get('model')).toBe('test-codex-model')
  expect(searchParams.get('haikuModel')).toBe('team/fast')
  expect(searchParams.has('sonnetModel')).toBe(false)
  expect(searchParams.get('opusModel')).toBe('team/large')
})

test('warns and keeps the dialog open when the primary model is only spaces', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const user = userEvent.setup()
  const completeKeyRequest = renderApiKeyImport('https://relay.example.com')
  await openImportDialog(user, completeKeyRequest)
  await user.click(screen.getByRole('radio', { name: 'Gemini' }))
  await user.type(screen.getByRole('combobox', { name: 'Primary Model' }), '  ')
  await user.click(screen.getByRole('button', { name: 'Open CC Switch' }))

  expect(await screen.findByText('Please select a primary model')).toBeVisible()
  expect(
    screen.getByRole('dialog', { name: 'Import to CC Switch' })
  ).toBeVisible()
  expect(open).not.toHaveBeenCalled()
})
