'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, ChevronRight, Mail, User } from 'lucide-react';

import { Button, Field, Input, Select } from '@/components/ui';

interface CompanyOption {
  id: string;
  name: string;
}

interface FormState {
  fullName: string;
  email: string;
  companyId: string;
  department: string;
}

type Status = 'idle' | 'loading' | 'success' | 'error';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterForm() {
  const [form, setForm] = useState<FormState>({ fullName: '', email: '', companyId: '', department: '' });
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [companiesError, setCompaniesError] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Any email works now (not just one matching a company's domain) — the admin/HR
  // approval step is the real gate, so the requester just tells us which company.
  useEffect(() => {
    fetch('/api/backend/auth/registration-companies')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((rows: CompanyOption[]) => setCompanies(rows))
      .catch(() => setCompaniesError(true));
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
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
    if (form.fullName.trim().length > 100 || form.department.trim().length > 100) {
      setErrorMsg('Name and department must be 100 characters or fewer.');
      setStatus('error');
      return;
    }
    if (!form.email.trim() || !EMAIL_RE.test(form.email)) {
      setErrorMsg('Please enter a valid email address.');
      setStatus('error');
      return;
    }
    if (!form.companyId) {
      setErrorMsg('Please choose your company.');
      setStatus('error');
      return;
    }

    setStatus('loading');

    try {
      const res = await fetch('/api/backend/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim().toLowerCase(),
          companyId: form.companyId,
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
              : res.status === 429
                ? 'Too many requests. Please try again in a few minutes.'
                : 'Registration failed. Please contact your administrator.'),
        );
        setStatus('error');
      }
    } catch {
      setErrorMsg("We couldn't reach the server. Check your connection and try again.");
      setStatus('error');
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
          Your request has been sent to your HR team and administrator. Once it&apos;s approved you&apos;ll get an
          email with a link to set your password, then you can sign in.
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
          placeholder="Jane Smith" autoComplete="name" maxLength={100} required />
      </Field>

      <Field label="Email">
        <Input icon={Mail} type="email" name="email" value={form.email} onChange={handleChange}
          placeholder="you@example.com" autoComplete="email" required />
      </Field>

      <Field label="Company" hint={companiesError ? 'Could not load the company list — please refresh.' : undefined}>
        <Select name="companyId" value={form.companyId} onChange={handleChange} aria-label="Company" required>
          <option value="">{companies.length === 0 ? 'Loading…' : '— Select your company —'}</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>

      <Field label="Department (optional)">
        <Input icon={Building2} type="text" name="department" value={form.department} onChange={handleChange}
          placeholder="e.g. Engineering" maxLength={100} />
      </Field>

      <Button type="submit" size="lg" loading={status === 'loading'} className="mt-2 w-full">
        {status === 'loading' ? 'Submitting…' : (<>Request Access <ChevronRight size={16} /></>)}
      </Button>
    </form>
  );
}
