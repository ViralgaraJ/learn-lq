import type { Metadata } from 'next';
import Link from 'next/link';

import { ContactLine, DocSection } from '@/components/status/DocSection';
import { PublicPageShell } from '@/components/status/PublicPageShell';
import { serverGetOrNull } from '@/lib/server/api';
import type { SupportContact } from '@/lib/services/support';

export const metadata: Metadata = { title: 'Terms of use · Spaize Trans LMS' };

/** Effective date of this version of the terms. */
const EFFECTIVE = '24 December 2026';

const LINK = 'text-cyan hover:underline';

export default async function TermsPage() {
  const support = await serverGetOrNull<SupportContact>('/auth/support-contact');
  return (
    <PublicPageShell title="Terms of use" subtitle={`The rules for using the Spaize Trans learning platform · effective ${EFFECTIVE}`}>
      <DocSection title="1. About these terms">
        <p>
          These terms apply to everyone who signs in to the Spaize Trans learning platform (&ldquo;the platform&rdquo;): employees,
          HR staff and administrators. Your organisation has a contract with us for the platform; if that contract says something
          different from these terms, the contract applies.
        </p>
      </DocSection>

      <DocSection title="2. Your account">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your account is given to you by your organisation, for your own training. Don&apos;t share it or let anyone else use it.</li>
          <li>Keep your password secret and tell your HR team straight away if you think someone else has used your account.</li>
          <li>Your organisation may limit how many devices you can be signed in on at once.</li>
          <li>Your organisation or we can deactivate your account, for example when you leave the organisation or if these terms are broken.</li>
        </ul>
      </DocSection>

      <DocSection title="3. Using the platform properly">
        <p>Don&apos;t:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>record, download, copy or share lesson videos or quiz questions, or show them to people outside your organisation&apos;s training;</li>
          <li>try to get around sign-in, device limits, lesson schedules or other protections, or reach data that isn&apos;t yours;</li>
          <li>disrupt the platform, for example with automated tools or excessive requests;</li>
          <li>post feedback that is unlawful, abusive, or contains other people&apos;s personal details.</li>
        </ul>
      </DocSection>

      <DocSection title="4. The training content">
        <p>
          The lessons, videos, quizzes and other materials belong to Spaize Trans and its presenters. While your account is active
          you may use them for your own training. This gives you no other rights to the content.
        </p>
      </DocSection>

      <DocSection title="5. What you add">
        <p>
          Feedback, ratings, comments and your profile photo stay yours. Your HR team and the platform administrators can see
          them, and we may use feedback to improve the training. How we handle your personal data is explained in
          the <Link href="/privacy" className={LINK}>privacy notice</Link>.
        </p>
      </DocSection>

      <DocSection title="6. Availability and changes">
        <p>
          We aim to keep the platform available as set out in the <Link href="/sla" className={LINK}>service levels</Link>, and
          post incidents and planned maintenance on the <Link href="/status" className={LINK}>status page</Link>. We improve the
          platform over time, so features may change.
        </p>
      </DocSection>

      <DocSection title="7. Responsibility">
        <p>
          The platform is provided for workplace training. To the extent the law allows, we aren&apos;t responsible for losses
          caused by using it other than as these terms describe, or by problems outside our control. Your organisation&apos;s
          contract sets out our responsibilities to it.
        </p>
      </DocSection>

      <DocSection title="8. Law, changes and contact">
        <p>
          These terms are governed by the laws of Sri Lanka. If we change them, we post the new version here with a new
          effective date; using the platform after that means you accept it.
        </p>
        <ContactLine email={support?.supportEmail} phone={support?.hotlinePhone} />
      </DocSection>
    </PublicPageShell>
  );
}
