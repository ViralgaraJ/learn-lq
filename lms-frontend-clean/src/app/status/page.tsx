import type { Metadata } from 'next';

import { PublicPageShell } from '@/components/status/PublicPageShell';
import { StatusPageClient } from '@/components/status/StatusPageClient';

export const metadata: Metadata = { title: 'System status · Spaize Trans LMS' };

export default function StatusPage() {
  return (
    <PublicPageShell title="System status" subtitle="Is the Spaize Trans learning platform working right now?">
      <StatusPageClient />
    </PublicPageShell>
  );
}
