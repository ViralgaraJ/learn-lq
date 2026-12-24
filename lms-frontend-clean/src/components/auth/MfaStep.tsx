'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertCircle, Copy, Download, KeyRound, ShieldCheck, Smartphone } from 'lucide-react';

import { Button, Field, Input } from '@/components/ui';
import type { MfaChallengePayload } from '@/lib/deviceSession';
import { accountApi } from '@/lib/services/account';
import { ApiError } from '@/lib/services/http';

interface MfaStepProps {
  challenge: MfaChallengePayload;
  loading: boolean;
  /** Error from the last sign-in attempt (e.g. a wrong code), shown above the input. */
  error: string | null;
  /** VERIFY: sign in with the app code or a recovery code. */
  onVerify: (input: { code?: string; recoveryCode?: string }) => void;
  /** ENROLL: setup is confirmed and the recovery codes were saved; finish signing in. */
  onEnrolled: () => void;
  /** The challenge is no longer usable; go back to the password step with this message. */
  onExpired: (message: string) => void;
  onBack: () => void;
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div role="alert" className="flex gap-3 rounded-cin-lg border border-rose/30 bg-rose/10 p-4 text-sm text-rose animate-fade-slide">
      <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
      <p className="font-semibold">{message}</p>
    </div>
  );
}

const digitsOnly = (v: string) => v.replace(/\D/g, '').slice(0, 6);

/** The admin two-factor step of the sign-in page: code entry, or first-time setup. */
export function MfaStep(props: MfaStepProps) {
  return props.challenge.mode === 'ENROLL' ? <EnrollStep {...props} /> : <VerifyStep {...props} />;
}

function VerifyStep({ loading, error, onVerify, onBack }: MfaStepProps) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState('');

  // A wrong code clears the box so the next one can be typed straight away.
  useEffect(() => {
    if (error) { setCode(''); setRecovery(''); }
  }, [error]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onVerify(useRecovery ? { recoveryCode: recovery.trim() } : { code });
  };

  return (
    <form onSubmit={submit} className="space-y-4 animate-fade-slide">
      <div className="flex items-start gap-3">
        <ShieldCheck size={20} className="mt-0.5 shrink-0 text-cyan" />
        <div>
          <h2 className="font-display text-lg font-extrabold text-text">Two-factor sign-in</h2>
          <p className="text-[13px] font-medium text-text2">
            {useRecovery
              ? 'Enter one of the recovery codes you saved when you set up two-factor sign-in. Each code works once.'
              : 'Enter the 6-digit code from your authenticator app.'}
          </p>
        </div>
      </div>

      {error && <ErrorBox message={error} />}

      {useRecovery ? (
        <Field label="Recovery code" htmlFor="mfa-recovery">
          <Input id="mfa-recovery" icon={KeyRound} value={recovery} onChange={(e) => setRecovery(e.target.value)}
            placeholder="xxxxx-xxxxx" autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus disabled={loading} />
        </Field>
      ) : (
        <Field label="Authenticator code" htmlFor="mfa-code">
          <Input id="mfa-code" icon={Smartphone} value={code} onChange={(e) => setCode(digitsOnly(e.target.value))}
            inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" autoFocus disabled={loading}
            className="tracking-[0.3em]" />
        </Field>
      )}

      <Button type="submit" size="lg" loading={loading} className="w-full"
        disabled={useRecovery ? recovery.trim().length < 10 : code.length !== 6}>
        {loading ? 'Checking…' : 'Verify & sign in'}
      </Button>

      <div className="flex items-center justify-between text-xs font-bold">
        <button type="button" onClick={onBack} className="text-text3 hover:text-text">Back</button>
        <button type="button" onClick={() => setUseRecovery((v) => !v)} className="text-cyan hover:underline">
          {useRecovery ? 'Use the authenticator app' : 'Use a recovery code instead'}
        </button>
      </div>
    </form>
  );
}

function EnrollStep({ challenge, loading, error, onEnrolled, onExpired, onBack }: MfaStepProps) {
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!challenge.otpauthUri) return;
    QRCode.toDataURL(challenge.otpauthUri, { margin: 1, width: 192 }).then(setQr).catch(() => setQr(null));
  }, [challenge.otpauthUri]);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSaving(true);
    try {
      const res = await accountApi.confirmMfaEnrollment(challenge.mfaToken, code);
      setCodes(res.recoveryCodes);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MFA_CHALLENGE_INVALID') {
        onExpired(err.message);
        return;
      }
      setCode('');
      setLocalError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (codes) {
    const text = `LearnIQ recovery codes\nEach code works once if you can't use your authenticator app.\n\n${codes.join('\n')}\n`;
    const copy = async () => {
      try { await navigator.clipboard.writeText(codes.join('\n')); setCopied(true); } catch { /* clipboard blocked */ }
    };
    const download = () => {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'learniq-recovery-codes.txt';
      a.click();
      URL.revokeObjectURL(url);
    };
    return (
      <div className="space-y-4 animate-fade-slide">
        <div className="flex items-start gap-3">
          <ShieldCheck size={20} className="mt-0.5 shrink-0 text-teal" />
          <div>
            <h2 className="font-display text-lg font-extrabold text-text">Save your recovery codes</h2>
            <p className="text-[13px] font-medium text-text2">
              If you lose your phone, each of these codes lets you sign in once. Keep them somewhere safe, like a password
              manager. They won&apos;t be shown again.
            </p>
          </div>
        </div>
        {error && <ErrorBox message={error} />}
        <ul className="grid grid-cols-2 gap-2 rounded-cin-lg border border-border bg-cyan-dimmer p-4 font-mono text-[13px] font-bold text-text"
          aria-label="Recovery codes">
          {codes.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={copy} className="flex-1"><Copy size={14} /> {copied ? 'Copied' : 'Copy'}</Button>
          <Button type="button" variant="secondary" onClick={download} className="flex-1"><Download size={14} /> Download .txt</Button>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-text2">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="h-4 w-4 accent-cyan" />
          I&apos;ve saved these codes
        </label>
        <Button type="button" size="lg" loading={loading} disabled={!saved} onClick={onEnrolled} className="w-full">
          {loading ? 'Signing in…' : 'Continue'}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={confirm} className="space-y-4 animate-fade-slide">
      <div className="flex items-start gap-3">
        <ShieldCheck size={20} className="mt-0.5 shrink-0 text-cyan" />
        <div>
          <h2 className="font-display text-lg font-extrabold text-text">Set up two-factor sign-in</h2>
          <p className="text-[13px] font-medium text-text2">
            Administrator accounts need a code from an authenticator app (Google Authenticator, Microsoft Authenticator,
            1Password…) at every sign-in. Scan this QR code with the app, then enter the 6-digit code it shows.
          </p>
        </div>
      </div>

      {(localError || error) && <ErrorBox message={(localError ?? error)!} />}

      <div className="flex justify-center">
        {qr
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={qr} alt="QR code for your authenticator app" width={192} height={192} className="rounded-cin-lg bg-white p-2" />
          : <div className="h-[192px] w-[192px] animate-pulse rounded-cin-lg bg-cyan-dimmer" aria-hidden />}
      </div>

      {challenge.secret && (
        <details className="rounded-cin-lg border border-border px-3.5 py-2.5 text-[12.5px] font-medium text-text2">
          <summary className="cursor-pointer font-bold text-text">Can&apos;t scan? Enter this key instead</summary>
          <p className="mt-2 break-all font-mono text-[13px] font-bold tracking-wider text-text">
            {challenge.secret.replace(/(.{4})/g, '$1 ').trim()}
          </p>
        </details>
      )}

      <Field label="Code from the app" htmlFor="mfa-enroll-code">
        <Input id="mfa-enroll-code" icon={Smartphone} value={code} onChange={(e) => setCode(digitsOnly(e.target.value))}
          inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" disabled={saving}
          className="tracking-[0.3em]" />
      </Field>

      <Button type="submit" size="lg" loading={saving} disabled={code.length !== 6} className="w-full">
        {saving ? 'Checking…' : 'Turn on two-factor sign-in'}
      </Button>
      <button type="button" onClick={onBack} className="w-full text-center text-xs font-bold text-text3 hover:text-text">
        Back
      </button>
    </form>
  );
}
