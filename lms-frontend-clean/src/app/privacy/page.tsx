import type { Metadata } from 'next';
import Link from 'next/link';

import { ContactLine, DocSection } from '@/components/status/DocSection';
import { PublicPageShell } from '@/components/status/PublicPageShell';
import { serverGetOrNull } from '@/lib/server/api';
import type { SupportContact } from '@/lib/services/support';

export const metadata: Metadata = { title: 'Privacy notice · Spaize Trans LMS' };

/** Effective date of this version of the notice. */
const EFFECTIVE = '24 December 2026';

const LINK = 'text-cyan hover:underline';
const STRONG = 'text-text';

export default async function PrivacyPage() {
  const support = await serverGetOrNull<SupportContact>('/auth/support-contact');
  return (
    <PublicPageShell title="Privacy notice" subtitle={`How the Spaize Trans learning platform uses your personal data · effective ${EFFECTIVE}`}>
      <DocSection title="1. Who we are, and who decides">
        <p>
          The Spaize Trans learning platform (&ldquo;the platform&rdquo;, &ldquo;we&rdquo;) gives organisations online training
          for their staff. It is built and run for Spaize Trans by ViralgaraJ (Pvt) Ltd., Sri Lanka.
        </p>
        <p>
          You have an account because your organisation (usually your employer) signed up for the platform. Under Sri
          Lanka&apos;s Personal Data Protection Act, No. 9 of 2022, <strong className={STRONG}>your organisation is the
          controller</strong> of your data: it decides who gets an account and what the training is for.
          <strong className={STRONG}> We process your data on its behalf</strong>, only to provide the platform, and under our
          contract with it. Your organisation&apos;s own privacy policy also applies.
        </p>
      </DocSection>

      <DocSection title="2. What we keep about you">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong className={STRONG}>Account:</strong> your name, work email, organisation, department, role, start date, and your profile photo if you add one.</li>
          <li><strong className={STRONG}>Learning:</strong> which lessons you watched and how far, quiz answers and scores, feedback and ratings you give, and which announcements you read.</li>
          <li><strong className={STRONG}>Sign-in and security:</strong> the devices and browsers you sign in from, their IP addresses, sign-in times and active sessions. Passwords are stored only as a one-way hash, never in readable form.</li>
          <li><strong className={STRONG}>Emails:</strong> a record of the emails we send you (invitations, password resets, lesson reminders).</li>
          <li><strong className={STRONG}>For HR staff:</strong> a log of the changes you make for your organisation (for example adding an employee), with the time, IP address and device.</li>
        </ul>
        <p>We don&apos;t ask for sensitive data such as health, religion or financial details, and you shouldn&apos;t put it in feedback.</p>
      </DocSection>

      <DocSection title="3. What we use it for">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Giving you your training: lessons, quizzes, your schedule and your progress.</li>
          <li>Showing your organisation&apos;s HR team and the platform administrators your progress, quiz results and feedback, so they can run and report on the training.</li>
          <li>Sending the emails your account needs, and lesson reminders when your organisation turns them on.</li>
          <li>Keeping accounts safe: limiting sign-in attempts and devices, and spotting misuse.</li>
          <li>Support, fixing problems, and measuring that the platform is available.</li>
        </ul>
        <p>
          We don&apos;t sell your data, show advertising, or use it for anything unrelated to your training. The platform uses
          only the cookies and browser storage it needs to keep you signed in and recognise your device; there are no
          advertising or tracking cookies.
        </p>
      </DocSection>

      <DocSection title="4. Who can see it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>You, on your dashboard and profile.</li>
          <li>HR staff of your own organisation. HR staff of other organisations can&apos;t see you.</li>
          <li>The platform administrators, who run the service and give support.</li>
          <li>
            Our hosting and email providers, who process it only to run the service: Amazon Web Services stores the platform
            and sends its email from its data centres in Mumbai, India. Your data is therefore kept outside Sri Lanka, protected
            as described in section 6.
          </li>
          <li>Authorities, only when the law requires us to.</li>
        </ul>
      </DocSection>

      <DocSection title="5. How long we keep it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your account and learning records: while your account exists. When your organisation removes your account, they are erased straight away.</li>
          <li>Records of emails sent: 90 days.</li>
          <li>Nightly backups: 14 days. Erased data disappears from the backups as they expire.</li>
          <li>When your organisation stops using the platform, we hand it a copy of its data on request and then erase it.</li>
        </ul>
      </DocSection>

      <DocSection title="6. How we protect it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>All connections are encrypted (HTTPS). Data and backups are stored encrypted.</li>
          <li>Passwords must meet a strength policy and are stored as a one-way hash. Administrators also need an authenticator app to sign in.</li>
          <li>Each organisation&apos;s data is kept apart, and every change HR makes is logged.</li>
        </ul>
      </DocSection>

      <DocSection title="7. Your rights">
        <p>Under the Personal Data Protection Act you can:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className={STRONG}>Get a copy of your data:</strong> sign in and use <strong className={STRONG}>Download my data</strong> on
            your profile page. It gives you everything we keep about you as a file.
          </li>
          <li><strong className={STRONG}>Have it corrected:</strong> you can change your photo, email and password yourself; your HR team can correct the rest.</li>
          <li><strong className={STRONG}>Have it erased,</strong> or object to how it is used.</li>
        </ul>
        <p>
          Because your organisation decides about your account, send requests to correct, erase or object to your HR team.
          If you contact us instead, we pass your request to your organisation and help it answer. If you&apos;re not satisfied,
          you can complain to the Data Protection Authority of Sri Lanka.
        </p>
      </DocSection>

      <DocSection title="8. Changes and contact">
        <p>
          If we change this notice, we post the new version here with a new effective date, and tell organisations about
          important changes. See also the <Link href="/terms" className={LINK}>terms of use</Link> and
          the <Link href="/sla" className={LINK}>service levels</Link>.
        </p>
        <ContactLine email={support?.supportEmail} phone={support?.hotlinePhone} />
      </DocSection>
    </PublicPageShell>
  );
}
