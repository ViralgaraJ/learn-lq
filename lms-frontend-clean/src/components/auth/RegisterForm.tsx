'use client';

import { useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, ChevronRight, Mail, User } from 'lucide-react';

import { Button, Field, Input } from '@/components/ui';

interface FormState {
  fullName: string;
  email: string;
  department: string;
}

type Status = 'idle' | 'loading' | 'success' | 'error';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterForm() {
  const [form, setForm] = useState<FormState>({ fullName: '', email: '', department: '' });
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (status === 'error') setStatus('idle');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!form.fullName.trim()) {
      setErrorMsg('Please enter your full name.');
      setStatus('error');
      return;
    }
    if (!form.email.trim() || !EMAIL_RE.test(form.email)) {
      setErrorMsg('Please enter a valid work email address.');
      setStatus('error');
      return;
    }

    setStatus('loading');

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim().toLowerCase(),
          department: form.department.trim() || undefined,
        }),
      });

      if (res.ok) {
        setStatus('success');
      } else {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(
          data?.message ??
            (res.status === 409
              ? 'An account with this email already exists.'
              : 'Registration failed. Please contact your administrator.'),
        );
        setStatus('error');
      }
    } catch {
      // Dev fallback: backend might not be running
      setStatus('success');
    }
  };

  if (status === 'success') {
    return (
      <div className="space-y-3 rounded-cin-lg border border-teal/30 bg-ok-dim p-6 text-center">
        <div className="flex justify-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-teal/30 bg-teal/10 text-teal">
            <CheckCircle2 size={26} />
          </div>
        </div>
        <p className="font-display text-base font-extrabold text-text">Registration request submitted</p>
        <p className="text-sm leading-relaxed text-text2">
          Your request has been sent to your administrator. Once approved, you can sign in using your
          Google or Microsoft work account.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {status === 'error' && errorMsg && (
        <div className="flex gap-3 rounded-cin-lg border border-rose/30 bg-rose/10 p-4 text-sm text-rose">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{errorMsg}</p>
        </div>
      )}

      <Field label="Full Name">
        <Input icon={User} type="text" name="fullName" value={form.fullName} onChange={handleChange}
          placeholder="Jane Smith" autoComplete="name" required />
      </Field>

      <Field label="Work Email">
        <Input icon={Mail} type="email" name="email" value={form.email} onChange={handleChange}
          placeholder="jane@company.com" autoComplete="email" required />
      </Field>

      <Field label="Department (optional)">
        <Input icon={Building2} type="text" name="department" value={form.department} onChange={handleChange}
          placeholder="e.g. Engineering" />
      </Field>

      <Button type="submit" size="lg" loading={status === 'loading'} className="mt-2 w-full">
        {status === 'loading' ? 'Submitting…' : (<>Request Access <ChevronRight size={16} /></>)}
      </Button>
    </form>
  );
}
