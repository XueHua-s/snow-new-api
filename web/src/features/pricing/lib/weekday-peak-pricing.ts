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
import {
  MATCH_GTE,
  MATCH_LT,
  SOURCE_TIME,
  type RequestRuleGroup,
} from './billing-rule-types'

export function getBeijingWeekdayPeakHours(
  groups: RequestRuleGroup[]
): string[] | null {
  const windows: { start: number; end: number }[] = []
  for (const group of groups) {
    if (Number(group.multiplier) !== 2 || group.conditions.length !== 4) {
      return null
    }

    const time = new Map<string, number>()
    for (const condition of group.conditions) {
      if (
        condition.source !== SOURCE_TIME ||
        condition.timezone !== 'Asia/Shanghai'
      ) {
        return null
      }
      time.set(
        `${condition.timeFunc}:${condition.mode}`,
        Number(condition.value)
      )
    }

    if (
      time.get(`request_weekday:${MATCH_GTE}`) !== 1 ||
      time.get(`request_weekday:${MATCH_LT}`) !== 6
    ) {
      return null
    }

    const start = time.get(`request_hour:${MATCH_GTE}`)
    const end = time.get(`request_hour:${MATCH_LT}`)
    if (
      start === undefined ||
      end === undefined ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > 24 ||
      start >= end
    ) {
      return null
    }

    windows.push({ start, end })
  }

  windows.sort((a, b) => a.start - b.start)
  if (
    windows.length === 0 ||
    windows.some(
      ({ start }, index) => index > 0 && start < windows[index - 1].end
    )
  ) {
    return null
  }
  return windows.map(
    ({ start, end }) =>
      `${String(start).padStart(2, '0')}:00–${String(end).padStart(2, '0')}:00`
  )
}
