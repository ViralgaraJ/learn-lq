import { LifeBuoy, Mail, Phone } from 'lucide-react';

import { telHref, type SupportContact } from '@/lib/services/support';

/**
 * Sign-in and password pages: how to reach support for people who can't sign in. Shown only
 * when an admin has set a contact and allowed it here (the backend returns nothing otherwise).
 */
export function SignInSupport({ contact }: { contact: SupportContact | null | undefined }) {
  if (!contact || (!contact.hotlinePhone && !contact.supportEmail)) return null;
  return (
    <section aria-label="Need help signing in?" className="rounded-cin-lg border border-border bg-cyan/[0.02] px-4 py-3.5">
      <p className="flex items-center gap-2 text-[12.5px] font-extrabold text-text">
        <LifeBuoy size={14} className="text-teal" /> Need help signing in?
      </p>
      <ul className="mt-2 space-y-1.5">
        {contact.hotlinePhone && (
          <li className="flex flex-wrap items-center gap-x-2 text-[12.5px] font-semibold text-text2">
            <Phone size={13} className="text-text3" />
            <a href={telHref(contact.hotlinePhone)} className="font-bold text-cyan hover:underline">{contact.hotlinePhone}</a>
            {contact.hotlineHours && <span className="text-[11.5px] text-text3">· {contact.hotlineHours}</span>}
          </li>
        )}
        {contact.supportEmail && (
          <li className="flex flex-wrap items-center gap-x-2 text-[12.5px] font-semibold text-text2">
            <Mail size={13} className="text-text3" />
            <a href={`mailto:${contact.supportEmail}?subject=${encodeURIComponent('Help signing in')}`}
              className="break-all font-bold text-cyan hover:underline">{contact.supportEmail}</a>
            {contact.emailResponseTime && <span className="text-[11.5px] text-text3">· {contact.emailResponseTime}</span>}
          </li>
        )}
      </ul>
    </section>
  );
}
