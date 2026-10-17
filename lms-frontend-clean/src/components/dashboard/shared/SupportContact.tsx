'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Clock, Copy, Info, LifeBuoy, Mail, Phone, RefreshCw } from 'lucide-react';

import { Button, Modal } from '@/components/ui';
import {
  hasSupportContact, supportApi, supportMailto, telHref, OPEN_SUPPORT_EVENT, type SupportContact,
} from '@/lib/services';
import { cn } from '@/lib/utils';
import type { UserRole } from '@/types';

const ROLE_NAME: Record<UserRole, string> = { ADMIN: 'Admin', HR: 'HR', EMPLOYEE: 'Employee' };

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the value is on screen to copy by hand */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? 'Copied' : label}
      title={label}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-cin border border-border text-text3 transition-colors hover:border-border2 hover:bg-cyan-dimmer hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40"
    >
      {copied ? <Check size={15} className="text-teal" /> : <Copy size={15} />}
    </button>
  );
}

/**
 * One way to reach support, as a full-width row: what it is on the left, the action on the
 * right. On phones the action drops under the details at full width. Nothing wraps mid-word
 * or squeezes, whatever the dialog's width.
 */
function ChannelRow({ icon: Icon, tone, title, value, href, action, detail, copyLabel }: {
  icon: typeof Phone; tone: string; title: string; value: string; href: string; action: string;
  detail?: string | null; copyLabel: string;
}) {
  return (
    <section aria-label={title}
      className="flex flex-col gap-3 rounded-cin-lg border border-border bg-cyan/[0.02] p-4 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-cin-lg', tone)}><Icon size={19} /></span>
        <div className="min-w-0">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-text3">{title}</p>
          <a href={href} className="block truncate font-display text-[16px] font-extrabold leading-tight text-text hover:text-cyan" title={value}>{value}</a>
          {detail && (
            <p className="mt-0.5 flex items-center gap-1.5 text-[12px] font-medium text-text2">
              <Clock size={12} className="shrink-0 text-text3" /> <span className="truncate">{detail}</span>
            </p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <a href={href}
          className="inline-flex h-9 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-cin bg-gradient-to-r from-cyan to-violet px-4 text-[13px] font-extrabold text-white shadow-glow transition-opacity hover:opacity-90 sm:flex-none">
          <Icon size={14} /> {action}
        </a>
        <CopyButton value={value} label={copyLabel} />
      </div>
    </section>
  );
}

/**
 * How to reach support: the hotline and the email, each with a one-tap action. Used in
 * the Help & support dialog and as the admin's live preview.
 */
export function SupportContactDetails({ contact, who, subject }: {
  contact: SupportContact;
  who?: { name?: string | null; email?: string | null; role?: UserRole };
  /** The email's subject; defaults to "Support request from <name>". */
  subject?: string;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        {contact.hotlinePhone && (
          <ChannelRow icon={Phone} tone="bg-teal/10 text-teal" title="Hotline" value={contact.hotlinePhone}
            href={telHref(contact.hotlinePhone)} action="Call now" detail={contact.hotlineHours} copyLabel="Copy the hotline number" />
        )}
        {contact.supportEmail && (
          <ChannelRow icon={Mail} tone="bg-cyan/10 text-cyan" title="Email" value={contact.supportEmail}
            href={supportMailto(contact.supportEmail, { name: who?.name, email: who?.email, role: who?.role ? ROLE_NAME[who.role] : undefined }, subject)}
            action="Send email" detail={contact.emailResponseTime} copyLabel="Copy the support email" />
        )}
      </div>
      {contact.note && (
        <p className="flex items-start gap-2 rounded-cin border border-amber/25 bg-amber/[0.06] px-3.5 py-2.5 text-[12.5px] font-semibold leading-relaxed text-text2">
          <Info size={14} className="mt-0.5 shrink-0 text-amber" /> <span className="whitespace-pre-line">{contact.note}</span>
        </p>
      )}
    </div>
  );
}

/**
 * The Help & support dialog, opened from the sidebar or the user menu (OPEN_SUPPORT_EVENT).
 * Mounted once in the dashboard shell; loads the details each time it opens, so a change an
 * admin makes shows straight away.
 */
export function SupportDialogHost({ role, user }: {
  role: UserRole;
  user: { name?: string | null; email?: string | null };
}) {
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState<SupportContact | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(() => {
    setState('loading');
    supportApi.contact()
      .then((c) => { setContact(c); setState('ready'); })
      .catch(() => setState('error'));
  }, []);

  useEffect(() => {
    const onOpen = () => { setOpen(true); load(); };
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen);
  }, [load]);

  if (!open) return null;
  const escalateTo = role === 'EMPLOYEE' ? 'your HR team' : 'your Spaize Trans contact';

  return (
    <Modal title="Help & support" subtitle="Having a problem with the platform? Our support team can help." onClose={() => setOpen(false)} className="max-w-[620px]">
      <div className="space-y-4 px-4 pb-5 pt-4 sm:px-6">
        {state === 'loading' && <div className="h-36 animate-pulse rounded-cin-lg bg-cyan/[0.06]" aria-label="Loading support details" />}
        {state === 'error' && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-cin border border-rose/30 bg-rose/[0.06] px-4 py-3 text-[13px] font-semibold text-rose">
            Couldn&apos;t load the support details.
            <Button size="sm" variant="ghost" onClick={load}><RefreshCw size={14} /> Retry</Button>
          </div>
        )}
        {state === 'ready' && (hasSupportContact(contact) ? (
          <>
            <SupportContactDetails contact={contact} who={{ ...user, role }} />
            <div className="rounded-cin border border-border px-4 py-3">
              <p className="text-[12px] font-extrabold uppercase tracking-wider text-text3">To help us help you faster</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[12.5px] font-medium text-text2">
                <li>Tell us the email you sign in with{user.email ? <> (<span className="font-bold text-text">{user.email}</span>)</> : null}.</li>
                <li>Say what you were doing and what went wrong, with any error message you saw.</li>
                <li>A screenshot helps when you email us.</li>
              </ul>
            </div>
          </>
        ) : (
          <div className="flex items-start gap-3 rounded-cin-lg border border-border px-4 py-4">
            <LifeBuoy size={18} className="mt-0.5 shrink-0 text-text3" />
            <p className="text-[13px] font-semibold leading-relaxed text-text2">
              Support contact details haven&apos;t been set up yet. Please contact {escalateTo} for help.
            </p>
          </div>
        ))}
      </div>
    </Modal>
  );
}
