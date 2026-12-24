import type { ReactNode } from 'react';

import { Card } from '@/components/ui';

/** One numbered part of a public document page (privacy notice, terms). */
export function DocSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card padding="md" className="space-y-3 text-[13.5px] font-medium leading-relaxed text-text2">
      <h2 className="font-display text-[16px] font-extrabold text-text">{title}</h2>
      {children}
    </Card>
  );
}

/** The support contact line, when an admin chose to show it before sign-in. */
export function ContactLine({ email, phone }: { email?: string | null; phone?: string | null }) {
  if (!email && !phone) return null;
  return (
    <p>
      Contact:{' '}
      {phone && <a href={`tel:${phone}`} className="text-cyan hover:underline">{phone}</a>}
      {phone && email && ' · '}
      {email && <a href={`mailto:${email}`} className="text-cyan hover:underline">{email}</a>}
    </p>
  );
}
