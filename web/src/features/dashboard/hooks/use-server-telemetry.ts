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
import { useEffect, useState } from 'react'
import {
  isServerTelemetrySnapshot,
  type ServerTelemetryConnection,
  type ServerTelemetrySnapshot,
} from '../server-telemetry'

const SERVER_TELEMETRY_URL = '/api/server-telemetry'
const POLL_INTERVAL_MS = 10000

export function useServerTelemetry(): {
  snapshot: ServerTelemetrySnapshot | null
  connection: ServerTelemetryConnection
} {
  const [snapshot, setSnapshot] = useState<ServerTelemetrySnapshot | null>(null)
  const [connection, setConnection] = useState<ServerTelemetryConnection>('connecting')

  useEffect(() => {
    let disposed = false
    let timer: number | undefined
    let hasSnapshot = false
    // Read visibility through a helper so TS's narrowing of the earlier
    // visibilityState comparison does not leak across the awaited request.
    const isDocumentHidden = () => document.visibilityState === 'hidden'

    const poll = async () => {
      if (disposed || isDocumentHidden()) return
      setConnection(hasSnapshot ? 'reconnecting' : 'connecting')
      try {
        const response = await fetch(SERVER_TELEMETRY_URL, { cache: 'no-store' })
        if (!response.ok) throw new Error(`telemetry request failed: ${response.status}`)
        const payload: unknown = await response.json()
        if (!isServerTelemetrySnapshot(payload)) throw new Error('invalid telemetry payload')
        if (!disposed) {
          hasSnapshot = true
          setSnapshot(payload)
          setConnection('online')
        }
      } catch {
        if (!disposed) setConnection('reconnecting')
      }
      if (!disposed && !isDocumentHidden()) {
        timer = window.setTimeout(poll, POLL_INTERVAL_MS)
      }
    }

    const onVisibilityChange = () => {
      window.clearTimeout(timer)
      if (document.visibilityState === 'visible') void poll()
    }

    void poll()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return { snapshot, connection }
}
