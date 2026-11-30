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
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { RichContent } from '@/components/rich-content'
import { Button } from '@/components/ui/button'
import { useAnnouncements } from '@/features/dashboard/hooks/use-status-data'
import { getAnnouncementColorClass } from '@/lib/colors'
import { formatDateTimeObject } from '@/lib/time'

const SEEN_STORAGE_KEY = 'newapi:announcements-popup-seen'

/**
 * Shows the current site announcements once per browser (until they change).
 * Mounted at the app root so first-time visitors see it on any public page.
 */
export function AnnouncementFirstVisitDialog() {
  const { t } = useTranslation()
  const { items, loading } = useAnnouncements()
  const [dismissedFingerprint, setDismissedFingerprint] = useState<string | null>(
    null
  )

  const fingerprint = useMemo(
    () =>
      items
        .map((item) => `${item.publishDate || ''}|${item.content || ''}`)
        .join('\n'),
    [items]
  )

  const shouldOpen = useMemo(() => {
    if (loading || !fingerprint) return false
    if (window.location.pathname.startsWith('/setup')) return false
    if (dismissedFingerprint === fingerprint) return false
    try {
      return window.localStorage.getItem(SEEN_STORAGE_KEY) !== fingerprint
    } catch {
      /* localStorage unavailable: show once per mount */
      return true
    }
  }, [dismissedFingerprint, fingerprint, loading])

  const handleOpenChange = (next: boolean) => {
    if (next || !fingerprint) return
    setDismissedFingerprint(fingerprint)
    try {
      window.localStorage.setItem(SEEN_STORAGE_KEY, fingerprint)
    } catch {
      /* ignore */
    }
  }

  if (items.length === 0) return null

  return (
    <Dialog
      open={shouldOpen}
      onOpenChange={handleOpenChange}
      title={t('Announcements')}
      description={t('Latest platform updates and notices')}
      contentClassName='sm:max-w-xl'
      footer={
        <Button type='button' onClick={() => handleOpenChange(false)}>
          {t('Close')}
        </Button>
      }
    >
      <div className='space-y-3'>
        {items.map((item) => (
          <article
            key={
              item.id !== undefined && item.id !== null
                ? `id:${item.id}`
                : `${item.publishDate || ''}|${(item.content || '').slice(0, 80)}`
            }
            className='rounded-lg border p-3'
          >
            <div className='text-muted-foreground mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs'>
              <span
                className={`inline-block size-2 rounded-full ${getAnnouncementColorClass(item.type)}`}
              />
              {item.publishDate ? (
                <span>
                  {formatDateTimeObject(new Date(item.publishDate))}
                </span>
              ) : null}
              {item.extra ? <span>· {item.extra}</span> : null}
            </div>
            <RichContent breaks content={item.content || ''} />
          </article>
        ))}
      </div>
    </Dialog>
  )
}
