import Link from 'next/link';
import { Download, FileLock2 } from 'lucide-react';

import { Card } from '@/components/ui';
import { privacyApi } from '@/lib/services/privacy';

/**
 * "Your data" on every profile page: download everything the platform keeps about you, and how to
 * have your account deleted (your organisation decides that, so the request goes through them).
 */
export function MyDataCard({ role }: { role: 'EMPLOYEE' | 'HR' | 'ADMIN' }) {
  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex items-center gap-2.5">
        <FileLock2 size={18} className="text-cyan" />
        <h2 className="font-display text-lg font-extrabold text-text">Your data</h2>
      </div>
      <p className="text-[13px] font-medium leading-relaxed text-text2">
        Download a copy of everything the platform keeps about you: your account, progress, quiz answers, feedback,
        sign-in history and the emails we sent you. Passwords and sign-in codes are never included.
      </p>
      <a
        href={privacyApi.myDataUrl()}
        download
        className="inline-flex h-11 items-center gap-2 rounded-cin-lg border border-border2 bg-cyan-dimmer px-5 font-display text-[14px] font-bold text-text transition-colors hover:border-cyan/40 hover:text-cyan"
      >
        <Download size={16} /> Download my data
      </a>
      <p className="text-[12.5px] font-medium leading-relaxed text-text3">
        {role === 'ADMIN'
          ? 'Platform admin accounts are removed by another admin.'
          : role === 'HR'
            ? 'To have your account and its data deleted, ask the platform administrator through support.'
            : 'To have your account and its data deleted, or something in it corrected, ask your HR team.'}
        {' '}See the <Link href="/privacy" className="text-cyan hover:underline">privacy notice</Link> for how your data is used.
      </p>
    </Card>
  );
}
