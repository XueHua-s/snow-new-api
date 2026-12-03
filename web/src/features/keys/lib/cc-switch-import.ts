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
export type CCSwitchApp = 'claude' | 'codex' | 'gemini'

export type CCSwitchModels = {
  primary?: string
  haiku?: string
  sonnet?: string
  opus?: string
}

type CCSwitchProvider = {
  app: CCSwitchApp
  name: string
  models: CCSwitchModels
  apiKey: string
  serverAddress: string
  dashboardOrigin: string
}

const BALANCE_USAGE_SCRIPT = `({
  request: {
    url: "{{baseUrl}}/api/usage/token/balance",
    method: "GET",
    headers: { "Authorization": "Bearer {{apiKey}}" }
  },
  extractor: function (response) {
    var data = response && response.data;
    if (response && response.success === true && data &&
        Number.isFinite(data.remaining) && typeof data.unit === "string") {
      return { isValid: true, remaining: data.remaining, unit: data.unit };
    }
    return {
      isValid: false,
      invalidMessage: response && typeof response.message === "string" ? response.message : undefined
    };
  }
})`

// The inference gateway can be hosted separately from the dashboard balance API.
export function buildCCSwitchImportLink(
  provider: CCSwitchProvider
): string | null {
  const serverAddress = provider.serverAddress.trim()
  if (!/^https?:\/\/[^/\\]/i.test(serverAddress)) return null

  let serverUrl: URL
  try {
    serverUrl = new URL(serverAddress)
  } catch {
    return null
  }

  // Claude Code and Gemini CLI add their own version paths. Codex needs /v1.
  const basePath = serverUrl.pathname
    .replace(/\/+$/, '')
    .replace(/\/v1(?:beta)?$/, '')
  serverUrl.pathname = provider.app === 'codex' ? `${basePath}/v1` : basePath
  const endpoint =
    serverUrl.pathname === '/'
      ? serverUrl.href.replace(/\/(?=[?#]|$)/, '')
      : serverUrl.href
  const apiKey = provider.apiKey.startsWith('sk-')
    ? provider.apiKey
    : `sk-${provider.apiKey}`

  const params = new URLSearchParams({
    resource: 'provider',
    app: provider.app,
    name: provider.name,
    endpoint,
    apiKey,
    homepage: provider.serverAddress,
    enabled: 'true',
    usageEnabled: 'true',
    usageBaseUrl: provider.dashboardOrigin,
    usageScript: btoa(BALANCE_USAGE_SCRIPT),
  })
  if (provider.models.primary) params.set('model', provider.models.primary)
  if (provider.app === 'claude') {
    if (provider.models.haiku) params.set('haikuModel', provider.models.haiku)
    if (provider.models.sonnet) {
      params.set('sonnetModel', provider.models.sonnet)
    }
    if (provider.models.opus) params.set('opusModel', provider.models.opus)
  }

  return `ccswitch://v1/import?${params}`
}
