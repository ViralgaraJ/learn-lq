import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Card } from '@/components/ui';
import { PublicPageShell } from '@/components/status/PublicPageShell';
import { serverGetOrNull } from '@/lib/server/api';
import type { SupportContact } from '@/lib/services/support';

export const metadata: Metadata = { title: 'Service levels · Spaize Trans LMS' };

/** Effective date of this version of the service levels. */
const SLA_EFFECTIVE = '24 December 2026';

const RESPONSE: { level: string; example: string; response: string }[] = [
  { level: 'Critical', example: 'The platform is down, or nobody can sign in.', response: 'Within 1 hour, with status page updates at least every 2 hours until it is fixed' },
  { level: 'High', example: 'A main feature is broken for many people: videos, quizzes, progress or reports.', response: 'Within 4 support hours' },
  { level: 'Normal', example: 'A problem for one person, or one with a workaround.', response: 'Within 1 business day' },
  { level: 'Question or request', example: 'How-to questions, account changes, new seats.', response: 'Within 2 business days' },
];

export default async function SlaPage() {
  // Only when an admin set a support contact and allowed it to be shown before sign-in.
  const support = await serverGetOrNull<SupportContact>('/auth/support-contact');
  return (
    <PublicPageShell title="Service levels" subtitle={`What we promise for the Spaize Trans learning platform · effective ${SLA_EFFECTIVE}`}>
      <Section title="1. Availability">
        <p>
          The platform is available at least <strong className="text-text">99.5% of the time each calendar month</strong>.
          That allows at most about 3 hours 39 minutes of unplanned downtime in a 30-day month.
        </p>
        <p>
          Availability is measured every minute by the platform itself. A minute counts as available when the platform is
          running and can read and save your data. The figures for every day of the last 90 days are on
          the <Link href="/status" className="text-cyan hover:underline">status page</Link>.
        </p>
      </Section>

      <Section title="2. What doesn't count as downtime">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Planned maintenance announced on the status page at least <strong className="text-text">48 hours</strong> before it
            starts. We plan it outside 08:00–20:00 Sri Lanka time where we can, and keep it to at most 4 hours a month.
          </li>
          <li>Problems with your own internet connection, network, devices or browser.</li>
          <li>Wide outages at our cloud provider (Amazon Web Services) or on the internet, which we can&apos;t control.</li>
        </ul>
        <p>
          New versions of the platform are installed without notice. Each causes an interruption of usually under a minute,
          and that time does count as downtime.
        </p>
      </Section>

      <Section title="3. Support and response times">
        <p>
          Support hours are Monday to Friday, 09:00–17:00 Sri Lanka time, except public holidays
          {support?.hotlineHours ? <> (hotline: {support.hotlineHours})</> : null}. We are alerted automatically when the platform
          goes down, also outside support hours, and start work on it as soon as we can.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-border text-[10.5px] font-extrabold uppercase tracking-wider text-text3">
                <th className="py-2 pr-3">Priority</th><th className="py-2 pr-3">For example</th><th className="py-2">First response</th>
              </tr>
            </thead>
            <tbody>
              {RESPONSE.map((r) => (
                <tr key={r.level} className="border-b border-border/60 align-top">
                  <td className="py-2.5 pr-3 font-bold text-text">{r.level}</td>
                  <td className="py-2.5 pr-3">{r.example}</td>
                  <td className="py-2.5">{r.response}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>A first response means a person has read your report and replied; the time to a fix depends on the problem.</p>
        {(support?.supportEmail || support?.hotlinePhone) && (
          <p>
            Contact:{' '}
            {support.hotlinePhone && <a href={`tel:${support.hotlinePhone}`} className="text-cyan hover:underline">{support.hotlinePhone}</a>}
            {support.hotlinePhone && support.supportEmail && ' · '}
            {support.supportEmail && <a href={`mailto:${support.supportEmail}`} className="text-cyan hover:underline">{support.supportEmail}</a>}
          </p>
        )}
      </Section>

      <Section title="4. Your data">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>The database is backed up every night at 01:00 Sri Lanka time. Each backup is kept for 14 days, encrypted, in storage separate from the platform&apos;s server.</li>
          <li>If we ever have to restore a backup, at most the changes of the last 24 hours could be lost, and we aim to have the platform running again within 8 hours.</li>
          <li>Lesson videos are kept in separate encrypted cloud storage and aren&apos;t affected by a database restore.</li>
        </ul>
      </Section>

      <Section title="5. Keeping you informed">
        <p>
          Incidents and planned maintenance are posted on the <Link href="/status" className="text-cyan hover:underline">status page</Link>,
          with updates until they are resolved, and shown as a banner to everyone signed in.
        </p>
      </Section>

      <Section title="6. About this document">
        <p>
          These are service level targets. Any service credits or other remedies if a target is missed are set out in your
          organisation&apos;s contract with us; if your contract says something different, the contract applies.
        </p>
      </Section>
    </PublicPageShell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card padding="md" className="space-y-3 text-[13.5px] font-medium leading-relaxed text-text2">
      <h2 className="font-display text-[16px] font-extrabold text-text">{title}</h2>
      {children}
    </Card>
  );
}
