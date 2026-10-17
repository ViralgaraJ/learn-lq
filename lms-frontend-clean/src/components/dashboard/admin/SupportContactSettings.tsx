'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Eye, LifeBuoy, Mail, Phone, Save } from 'lucide-react';

import { Button, Card, Field, Input, Switch, Textarea } from '@/components/ui';
import { SupportContactDetails } from '@/components/dashboard/shared/SupportContact';
import {
  hasSupportContact, supportApi, SUPPORT_LIMITS, type SupportContactInput, type SupportContactSettings,
} from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

function toInput(s: SupportContactSettings): SupportContactInput {
  const c = s.contact;
  return {
    hotlinePhone: c.hotlinePhone ?? '',
    hotlineHours: c.hotlineHours ?? '',
    supportEmail: c.supportEmail ?? '',
    emailResponseTime: c.emailResponseTime ?? '',
    note: c.note ?? '',
    showOnSignIn: s.showOnSignIn,
  };
}

/** The same rules the backend applies, so mistakes show while typing. */
function validate(f: SupportContactInput): Partial<Record<keyof SupportContactInput, string>> {
  const e: Partial<Record<keyof SupportContactInput, string>> = {};
  const phone = f.hotlinePhone.trim();
  if (phone) {
    const digits = phone.replace(/\D/g, '').length;
    if (!/^\+?[0-9 ()\-.]+$/.test(phone) || digits < 7 || digits > 15) e.hotlinePhone = 'Enter a phone number, e.g. +94 11 234 5678';
  }
  const email = f.supportEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) e.supportEmail = 'Enter a valid email address';
  if (!phone && !email && f.note.trim()) e.note = 'Add a hotline number or a support email so people can contact you';
  return e;
}

/** Admin → Settings: the support hotline and email employees and HR see under Help & support. */
export function SupportContactSettingsCard() {
  const [saved, setSaved] = useState<SupportContactSettings | null>(null);
  const [form, setForm] = useState<SupportContactInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supportApi.settings()
      .then((s) => { setSaved(s); setForm(toInput(s)); })
      .catch(() => setMessage({ ok: false, text: 'Could not load the support contact.' }));
  }, []);

  const set = <K extends keyof SupportContactInput>(k: K, v: SupportContactInput[K]) => {
    setForm((f) => (f ? { ...f, [k]: v } : f));
    setMessage(null);
  };

  const errors = form ? validate(form) : {};
  const invalid = Object.keys(errors).length > 0;
  const dirty = !!form && !!saved && JSON.stringify(form) !== JSON.stringify(toInput(saved));
  // Only what would be saved: a phone or email that doesn't pass the checks isn't previewed.
  const phone = form && !errors.hotlinePhone ? form.hotlinePhone.trim() : '';
  const email = form && !errors.supportEmail ? form.supportEmail.trim() : '';
  const preview = form ? {
    hotlinePhone: phone || null,
    hotlineHours: phone ? form.hotlineHours.trim() || null : null,
    supportEmail: email || null,
    emailResponseTime: email ? form.emailResponseTime.trim() || null : null,
    note: form.note.trim() || null,
  } : null;
  const configured = hasSupportContact(preview);

  const save = async () => {
    if (!form || invalid) return;
    setSaving(true);
    setMessage(null);
    try {
      const next = await supportApi.update(form);
      setSaved(next);
      setForm(toInput(next));
      setMessage({
        ok: true,
        text: hasSupportContact(next.contact)
          ? 'Saved. Employees and HR see it under Help & support.'
          : 'Saved. No support contact is shown.',
      });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save the support contact.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-cin-lg bg-teal/10 text-teal">
          <LifeBuoy size={18} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[16px] font-extrabold text-text">Support contact</h2>
          <p className="mt-0.5 text-[12.5px] font-medium text-text2">
            The hotline and email employees and HR use when something goes wrong. They open it from
            Help &amp; support in the menu. Leave a field empty to not offer it.
          </p>
        </div>
      </div>

      {!form ? (
        message ? (
          <p role="alert" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-rose"><AlertCircle size={14} />{message.text}</p>
        ) : <div className="h-24 animate-pulse rounded-cin bg-cyan/[0.06]" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Hotline number" htmlFor="support-phone" error={errors.hotlinePhone} hint="With the country code, e.g. +94 11 234 5678">
              <Input id="support-phone" type="tel" inputMode="tel" autoComplete="off" icon={Phone} maxLength={SUPPORT_LIMITS.phone}
                invalid={!!errors.hotlinePhone} value={form.hotlinePhone} placeholder="+94 11 234 5678"
                onChange={(e) => set('hotlinePhone', e.target.value)} />
            </Field>
            <Field label="Hotline hours" htmlFor="support-hours" hint="When someone answers. Optional.">
              <Input id="support-hours" icon={Clock} maxLength={SUPPORT_LIMITS.hours} disabled={!form.hotlinePhone.trim()}
                value={form.hotlineHours} placeholder="Mon–Fri, 8:30 AM – 5:30 PM"
                onChange={(e) => set('hotlineHours', e.target.value)} />
            </Field>
            <Field label="Support email" htmlFor="support-email" error={errors.supportEmail}>
              <Input id="support-email" type="email" autoComplete="off" icon={Mail} maxLength={SUPPORT_LIMITS.email}
                invalid={!!errors.supportEmail} value={form.supportEmail} placeholder="support@company.com"
                onChange={(e) => set('supportEmail', e.target.value)} />
            </Field>
            <Field label="Email reply time" htmlFor="support-response" hint="What people can expect. Optional.">
              <Input id="support-response" icon={Clock} maxLength={SUPPORT_LIMITS.response} disabled={!form.supportEmail.trim()}
                value={form.emailResponseTime} placeholder="We reply within 1 business day"
                onChange={(e) => set('emailResponseTime', e.target.value)} />
            </Field>
          </div>

          <Field label="Note" htmlFor="support-note" error={errors.note}
            aside={<span className="text-[11px] font-semibold tabular-nums text-text3">{form.note.length}/{SUPPORT_LIMITS.note}</span>}
            hint="Shown under the contact details, e.g. what to call about and what to email about. Optional.">
            <Textarea id="support-note" rows={2} maxLength={SUPPORT_LIMITS.note} value={form.note}
              placeholder="For sign-in problems call the hotline. For anything else, email us."
              onChange={(e) => set('note', e.target.value)} />
          </Field>

          <div className="flex items-start gap-4 rounded-cin-lg border border-border px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-bold text-text">Show on the sign-in page</div>
              <p className="mt-0.5 text-[12.5px] font-medium leading-relaxed text-text3">
                {form.showOnSignIn
                  ? 'People who can’t sign in (forgotten password, locked out, new device) see how to reach support on the sign-in page.'
                  : 'Only signed-in employees and HR see the contact details.'}
              </p>
            </div>
            <Switch checked={form.showOnSignIn} onChange={(v) => set('showOnSignIn', v)} aria-label="Show on the sign-in page" />
          </div>

          <div className="space-y-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-text3"><Eye size={13} /> What employees and HR see</p>
            {configured && preview ? (
              <SupportContactDetails contact={preview} />
            ) : (
              <p className="rounded-cin-lg border border-dashed border-border px-4 py-4 text-[12.5px] font-semibold text-text3">
                Nothing yet. Help &amp; support tells people to contact their HR team (employees) or their Spaize Trans contact (HR).
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11.5px] font-medium text-text3">
              {saved?.updatedByName ? `Last changed by ${saved.updatedByName} · ${formatDate(saved.updatedAt)}` : ''}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-3">
              {message && (
                <span role="status" className={cn('inline-flex items-center gap-1.5 text-[12.5px] font-semibold', message.ok ? 'text-teal' : 'text-rose')}>
                  {message.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}{message.text}
                </span>
              )}
              <Button onClick={save} loading={saving} disabled={!dirty || invalid || saving}>
                <Save size={14} /> Save support contact
              </Button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
