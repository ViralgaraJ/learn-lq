'use client';

import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';

import { Badge, Card } from '@/components/ui';
import { relativeFromDate, updatedSinceRead, type Broadcast } from '@/data/notifications';
import { notificationApi } from '@/lib/services';
import { formatDateTime } from '@/lib/utils';

/** Announcements shown at once. */
const SHOWN = 5;

/**
 * Announcements sent to this user's role. The backend already filters by company and
 * audience, so this renders them, marks edited ones, and records that they were seen.
 */
export function AnnouncementsFeed({ refreshKey }: { refreshKey?: number } = {}) {
  const [items, setItems] = useState<Broadcast[] | null>(null);

  useEffect(() => {
    let active = true;
    notificationApi.listBroadcasts()
      .then((b) => {
        if (!active) return;
        setItems(b);
        // Shown here means seen. Labels below use what was loaded, so "Updated" still shows this time.
        const unseen = b.slice(0, SHOWN)
          .filter((x) => !x.id.startsWith('welcome-') && (!x.readAt || updatedSinceRead(x)))
          .map((x) => x.id);
        if (unseen.length > 0) notificationApi.markRead(unseen).catch(() => { /* retried next visit */ });
      })
      .catch(() => { if (active) setItems([]); });
    return () => { active = false; };
  }, [refreshKey]);

  if (!items || items.length === 0) return null;

  return (
    <section aria-label="Announcements" className="space-y-3">
      <div className="flex items-center gap-2">
        <Megaphone size={15} className="text-cyan" />
        <h2 className="font-display text-[15px] font-extrabold text-text">Announcements</h2>
        <Badge tone="neutral">{items.length}</Badge>
      </div>
      <ul className="space-y-3">
        {items.slice(0, SHOWN).map((b) => (
          <li key={b.id}>
            <Card padding="md" className="space-y-1.5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 flex-1 font-display text-[14.5px] font-extrabold text-text">
                  {b.title}
                  {updatedSinceRead(b) && <Badge tone="amber" className="ml-2 align-middle">Updated</Badge>}
                </h3>
                <span className="shrink-0 text-right text-[11.5px] font-semibold text-text3">
                  {relativeFromDate(b.sentAt)}
                  {b.editedAt && (
                    <span className="block" title={formatDateTime(b.editedAt)}>
                      Edited {relativeFromDate(b.editedAt)}
                    </span>
                  )}
                </span>
              </div>
              <p className="whitespace-pre-line text-[12.5px] font-medium leading-relaxed text-text2">{b.message}</p>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
