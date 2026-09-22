'use client';

import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';

import { Badge, Card } from '@/components/ui';
import { relativeFromDate, type Broadcast } from '@/data/notifications';
import { notificationApi } from '@/lib/services';

/**
 * Announcements the admin (or platform) has broadcast to this user's role.
 * The backend already filters by company and audience, so this just renders them.
 */
export function AnnouncementsFeed({ refreshKey }: { refreshKey?: number } = {}) {
  const [items, setItems] = useState<Broadcast[] | null>(null);

  useEffect(() => {
    let active = true;
    notificationApi.listBroadcasts()
      .then((b) => { if (active) setItems(b); })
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
        {items.slice(0, 5).map((b) => (
          <li key={b.id}>
            <Card padding="md" className="space-y-1.5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 flex-1 font-display text-[14.5px] font-extrabold text-text">{b.title}</h3>
                <span className="shrink-0 text-[11.5px] font-semibold text-text3">{relativeFromDate(b.sentAt)}</span>
              </div>
              <p className="whitespace-pre-line text-[12.5px] font-medium leading-relaxed text-text2">{b.message}</p>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
