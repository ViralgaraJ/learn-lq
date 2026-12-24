'use client';

import { useEffect, useId, useState } from 'react';
import { AlertCircle, Copy, Download, ShieldCheck, ShieldAlert } from 'lucide-react';

import { Button, Card, Field, Input, PasswordInput } from '@/components/ui';
import { accountApi } from '@/lib/services/account';
import { ApiError } from '@/lib/services/http';
import { formatDate } from '@/lib/utils';

type Status = { enabled: boolean; enabledAt: string | null; recoveryCodesLeft: number };

/** Admin profile: two-factor sign-in status and new recovery codes. */
export function TwoFactorCard() {
  const id = useId();
  const [status, setStatus] = useState<Status | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  const load = () => accountApi.mfaStatus().then(setStatus).catch(() => setLoadError(true));
  useEffect(() => { void load(); }, []);

  const regenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await accountApi.regenerateRecoveryCodes(currentPassword, code);
      setCodes(res.recoveryCodes);
      setOpen(false);
      setCurrentPassword('');
      setCode('');
      void load();
    } catch (err) {
      setCode('');
      setError(err instanceof ApiError && err.status === 401 && err.code !== 'MFA_CODE_INVALID'
        ? 'Current password is incorrect.'
        : err instanceof ApiError ? err.message : 'Could not make new codes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const download = (list: string[]) => {
    const text = `LearnIQ recovery codes\nEach code works once if you can't use your authenticator app.\n\n${list.join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'learniq-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex items-center gap-2.5">
        <ShieldCheck size={18} className="text-cyan" />
        <h2 className="font-display text-lg font-extrabold text-text">Two-factor sign-in</h2>
      </div>

      {loadError && <p className="text-[13px] font-medium text-text3">Couldn&apos;t load your two-factor status.</p>}

      {status && !status.enabled && (
        <p className="flex items-start gap-2 text-[13px] font-medium text-text2">
          <ShieldAlert size={15} className="mt-0.5 shrink-0 text-amber" />
          Not set up yet. You&apos;ll be asked to set it up the next time you sign in.
        </p>
      )}

      {status?.enabled && (
        <div className="space-y-1 text-[13px] font-medium text-text2">
          <p>
            <span className="font-bold text-teal">On</span>
            {status.enabledAt && <> since {formatDate(status.enabledAt)}</>}. A code from your authenticator
            app is needed at every sign-in.
          </p>
          <p className={status.recoveryCodesLeft <= 2 ? 'font-bold text-amber' : ''}>
            Recovery codes left: {status.recoveryCodesLeft} of 10
          </p>
        </div>
      )}

      {codes && (
        <div className="space-y-3 rounded-cin-lg border border-teal/30 bg-teal/5 p-4">
          <p className="text-[13px] font-bold text-text">
            Your new recovery codes. The old ones no longer work. Save these now, they won&apos;t be shown again.
          </p>
          <ul className="grid grid-cols-2 gap-2 font-mono text-[13px] font-bold text-text" aria-label="New recovery codes">
            {codes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>
              <Copy size={13} /> Copy
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => download(codes)}>
              <Download size={13} /> Download .txt
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => setCodes(null)}>Done</Button>
          </div>
        </div>
      )}

      {status?.enabled && !open && !codes && (
        <Button type="button" variant="secondary" onClick={() => { setOpen(true); setError(null); }}>
          Make new recovery codes
        </Button>
      )}

      {open && (
        <form onSubmit={regenerate} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {error && (
            <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose sm:col-span-2">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
            </div>
          )}
          <Field label="Current password" htmlFor={`${id}-pw`}>
            <PasswordInput id={`${id}-pw`} autoComplete="current-password" required
              value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </Field>
          <Field label="Code from your app" htmlFor={`${id}-code`}>
            <Input id={`${id}-code`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          </Field>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" loading={saving} disabled={saving || !currentPassword || code.length !== 6}>
              Make new codes
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
          </div>
        </form>
      )}
    </Card>
  );
}
