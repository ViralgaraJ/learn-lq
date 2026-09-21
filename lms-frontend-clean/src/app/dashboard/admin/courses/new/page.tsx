import type { Metadata } from 'next';

import { CourseFormClient } from '@/components/dashboard/admin/CourseFormClient';
import type { PlatformSettings } from '@/lib/services/settings';
import { serverGetOrNull } from '@/lib/server/api';

export const metadata: Metadata = { title: 'New Course' };
export const dynamic = 'force-dynamic';

export default async function AdminNewCoursePage() {
  const settings = await serverGetOrNull<PlatformSettings>('/settings');
  return (
    <CourseFormClient
      mode="create"
      scheduleDefaults={settings ? { videosPerRelease: settings.defaultVideosPerRelease, releaseIntervalDays: settings.defaultReleaseIntervalDays } : undefined}
    />
  );
}
