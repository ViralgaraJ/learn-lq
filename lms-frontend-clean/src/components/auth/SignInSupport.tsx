'use client';

import { useState } from 'react';
import { LifeBuoy } from 'lucide-react';

import { Modal } from '@/components/ui';
import { SupportContactDetails } from '@/components/dashboard/shared/SupportContact';
import { hasSupportContact, type SupportContact } from '@/lib/services/support';

/**
 * Sign-in and password pages: a "Contact support" link that opens the same support dialog
 * as in the app, for people who can't sign in. Shown only when an admin has set a contact
 * and allowed it here (the backend returns nothing otherwise).
 */
export function SignInSupport({ contact }: { contact: SupportContact | null | undefined }) {
  const [open, setOpen] = useState(false);
  if (!hasSupportContact(contact)) return null;
  return (
    <>
      <p className="text-center text-[12.5px] font-semibold text-text3">
        Trouble signing in?{' '}
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 font-extrabold text-cyan hover:underline focus-visible:underline focus-visible:outline-none">
          <LifeBuoy size={13} /> Contact support
        </button>
      </p>
      {open && (
        <Modal title="Help signing in" subtitle="Can't sign in? Our support team can help." onClose={() => setOpen(false)} className="max-w-[620px]">
          <div className="space-y-4 px-4 pb-5 pt-4 sm:px-6">
            <SupportContactDetails contact={contact} subject="Help signing in" />
            <div className="rounded-cin border border-border px-4 py-3">
              <p className="text-[12px] font-extrabold uppercase tracking-wider text-text3">To help us help you faster</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[12.5px] font-medium text-text2">
                <li>Tell us the email address you sign in with.</li>
                <li>Say what happens when you try, with any message you see on the screen.</li>
                <li>Never share your password with anyone, including support.</li>
              </ul>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
