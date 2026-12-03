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

import { expect, test } from 'vitest'

import { buildCCSwitchImportLink, type CCSwitchApp } from '../cc-switch-import'

const provider = {
  app: 'claude',
  name: 'Team / 接口',
  apiKey: 'fixtureKey',
  models: {
    primary: 'team/chat+tools',
    haiku: 'team/fast',
    sonnet: '',
    opus: 'team/large',
  },
  serverAddress: 'https://relay.example.com/inference/',
  dashboardOrigin: 'https://dashboard.example.com',
} as const

test.each<[CCSwitchApp, string, string]>([
  [
    'claude',
    'https://relay.example.com/inference/',
    'https://relay.example.com/inference',
  ],
  [
    'gemini',
    'https://relay.example.com/inference/',
    'https://relay.example.com/inference',
  ],
  [
    'codex',
    'https://relay.example.com/inference/',
    'https://relay.example.com/inference/v1',
  ],
  [
    'codex',
    'https://relay.example.com/inference/v1/',
    'https://relay.example.com/inference/v1',
  ],
  [
    'claude',
    'https://relay.example.com/gateway/v1/',
    'https://relay.example.com/gateway',
  ],
  [
    'gemini',
    'https://relay.example.com/gateway/v1/',
    'https://relay.example.com/gateway',
  ],
  [
    'gemini',
    'https://relay.example.com/gateway/v1beta/',
    'https://relay.example.com/gateway',
  ],
  [
    'claude',
    'https://relay.example.com/gateway/v1-proxy/',
    'https://relay.example.com/gateway/v1-proxy',
  ],
  [
    'codex',
    'https://relay.example.com/v1/gateway',
    'https://relay.example.com/v1/gateway/v1',
  ],
  ['codex', 'https://v1', 'https://v1/v1'],
])(
  'imports %s via configured inference address %s',
  (app, serverAddress, endpoint) => {
    const link = new URL(
      buildCCSwitchImportLink({ ...provider, app, serverAddress }) ?? ''
    )
    expect(link.protocol).toBe('ccswitch:')
    expect(link.host).toBe('v1')
    expect(link.pathname).toBe('/import')
    expect(Object.fromEntries(link.searchParams)).toMatchObject({
      resource: 'provider',
      app,
      name: 'Team / 接口',
      endpoint,
      homepage: serverAddress,
      enabled: 'true',
      model: 'team/chat+tools',
    })
  }
)

test.each<CCSwitchApp>(['claude', 'codex', 'gemini'])(
  'rejects malformed or non-HTTP inference addresses for %s',
  (app) => {
    for (const serverAddress of [
      'relay.example.com',
      'https://[',
      '//relay.example.com',
      'ftp://relay.example.com',
      'https:///relay.example.com',
    ]) {
      expect(
        buildCCSwitchImportLink({ ...provider, app, serverAddress })
      ).toBeNull()
    }
  }
)

test('imports populated Claude model overrides and preserves an existing key prefix', () => {
  const link = new URL(
    buildCCSwitchImportLink({ ...provider, apiKey: 'sk-fixtureKey' }) ?? ''
  )
  expect(link.searchParams.get('haikuModel')).toBe('team/fast')
  expect(link.searchParams.get('opusModel')).toBe('team/large')
  expect(link.searchParams.has('sonnetModel')).toBe(false)
  expect(link.searchParams.get('apiKey')).toBe('sk-fixtureKey')
})

test.each<CCSwitchApp>(['codex', 'gemini'])(
  'omits Claude model overrides for %s',
  (app) => {
    const { searchParams } = new URL(
      buildCCSwitchImportLink({ ...provider, app }) ?? ''
    )
    expect(searchParams.has('haikuModel')).toBe(false)
    expect(searchParams.has('sonnetModel')).toBe(false)
    expect(searchParams.has('opusModel')).toBe(false)
  }
)

function getBalanceQuery() {
  const { searchParams } = new URL(buildCCSwitchImportLink(provider) ?? '')
  const source = atob(searchParams.get('usageScript') ?? '')
    .replaceAll('{{baseUrl}}', searchParams.get('usageBaseUrl') ?? '')
    .replaceAll('{{apiKey}}', searchParams.get('apiKey') ?? '')
  return runInNewContext(source) as {
    request: { url: string; method: string; headers: Record<string, string> }
    extractor: (response: unknown) => unknown
  }
}

test('enables balance queries against the dashboard with the prefixed key', () => {
  const { searchParams } = new URL(buildCCSwitchImportLink(provider) ?? '')
  expect(searchParams.get('usageEnabled')).toBe('true')
  expect(getBalanceQuery().request).toEqual({
    url: 'https://dashboard.example.com/api/usage/token/balance',
    method: 'GET',
    headers: { Authorization: 'Bearer sk-fixtureKey' },
  })
})

test('accepts a successful zero balance', () => {
  expect(
    getBalanceQuery().extractor({
      success: true,
      data: { remaining: 0, unit: 'USD' },
    })
  ).toEqual({ isValid: true, remaining: 0, unit: 'USD' })
})

test('surfaces a rejected balance query without accepting its payload', () => {
  expect(
    getBalanceQuery().extractor({
      success: false,
      message: 'Invalid token',
      data: { remaining: 5, unit: 'USD' },
    })
  ).toEqual({ isValid: false, invalidMessage: 'Invalid token' })
})

test('rejects malformed balance data even when the request succeeded', () => {
  expect(
    getBalanceQuery().extractor({
      success: true,
      data: { remaining: null, unit: 'USD' },
    })
  ).toMatchObject({ isValid: false })
})
