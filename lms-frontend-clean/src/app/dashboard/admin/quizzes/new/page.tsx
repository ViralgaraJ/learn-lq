import type { Metadata } from 'next';

import { QuizFormClient } from '@/components/dashboard/admin/QuizFormClient';
import type { PlatformSettings } from '@/lib/services/settings';
import { serverGetOrNull } from '@/lib/server/api';

export const metadata: Metadata = { title: 'New Quiz' };
export const dynamic = 'force-dynamic';

export default async function NewQuizPage() {
  const settings = await serverGetOrNull<PlatformSettings>('/settings');
  return <QuizFormClient mode="create" defaultPassingScorePct={settings?.defaultPassingScorePct} />;
}
