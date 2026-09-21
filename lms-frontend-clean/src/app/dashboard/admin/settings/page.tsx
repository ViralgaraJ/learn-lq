import type { Metadata } from 'next';

import { SettingsClient } from '@/components/dashboard/admin/SettingsClient';
import type { PlatformSettings, SystemStatus } from '@/lib/services/settings';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  const [settings, system] = await Promise.all([
    serverGet<PlatformSettings>('/settings'),
    serverGet<SystemStatus>('/settings/system'),
  ]);
  return <SettingsClient initial={settings} system={system} />;
}
