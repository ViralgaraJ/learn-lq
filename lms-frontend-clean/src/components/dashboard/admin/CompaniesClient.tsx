'use client';

import { useEffect, useState } from 'react';
import { Building, Plus, X } from 'lucide-react';

import { Badge, Button, Card, Field, IconButton, Input, PageHeader, StatCard } from '@/components/ui';
import { companyApi } from '@/lib/services';
import type { Company } from '@/types';

export function CompaniesClient() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const load = () => companyApi.list().then(setCompanies).catch(() => setCompanies([]));
  useEffect(() => { load(); }, []);

  const active = (companies ?? []).filter((c) => c.active).length;

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Companies"
        subtitle="Each company is an isolated tenant with its own HR, employees, and stats. The course catalog is shared."
        actions={<Button size="lg" onClick={() => setModalOpen(true)}><Plus size={15} /> Add company</Button>}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard icon={Building} value={companies?.length ?? 0} label="Companies" tone="cyan" />
        <StatCard icon={Building} value={active} label="Active" tone="teal" />
      </div>

      <Card padding="none">
        <div className="hidden grid-cols-[2fr_1.5fr_1fr_1fr] gap-4 border-b border-border px-5 py-3 text-[10.5px] font-extrabold uppercase tracking-wider text-text3 md:grid">
          <span>Company</span><span>Domain</span><span>Status</span><span>Created</span>
        </div>
        {companies === null ? (
          <p className="px-5 py-6 text-center text-sm font-semibold text-text2">Loading…</p>
        ) : companies.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm font-semibold text-text2">No companies yet. Add your first one.</p>
        ) : (
          <ul>
            {companies.map((c, idx) => (
              <li key={c.id} className={idx < companies.length - 1 ? 'border-b border-border' : ''}>
                <div className="grid grid-cols-1 items-center gap-2 px-5 py-3.5 md:grid-cols-[2fr_1.5fr_1fr_1fr] md:gap-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan"><Building size={16} /></span>
                    <span className="font-display text-[14px] font-bold text-text">{c.name}</span>
                  </div>
                  <span className="text-[13px] font-medium text-text2">{c.domain ?? '—'}</span>
                  <span><Badge tone={c.active ? 'teal' : 'rose'}>{c.active ? 'Active' : 'Inactive'}</Badge></span>
                  <span className="text-[12.5px] font-medium text-text3">{new Date(c.createdAt).toLocaleDateString()}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {modalOpen && (
        <AddCompanyModal onClose={() => setModalOpen(false)} onCreated={() => { setModalOpen(false); load(); }} />
      )}
    </div>
  );
}

function AddCompanyModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) return setError('Enter a company name.');
    setError(null);
    setSaving(true);
    try {
      await companyApi.create({ name: name.trim(), domain: domain.trim() || undefined });
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the company.');
      setSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-6 backdrop-blur-sm" onClick={onClose}>
      <Card glow padding="none" className="w-full max-w-[440px] animate-panel-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <div>
            <h3 className="font-display text-lg font-extrabold text-text">Add company</h3>
            <p className="mt-0.5 text-[12.5px] font-medium text-text2">A new isolated tenant. Add an HR for it from User Management.</p>
          </div>
          <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="space-y-4 px-6 py-5">
          {error && <div className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</div>}
          <Field label="Company name"><Input placeholder="Acme Corp" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Email domain (optional)"><Input placeholder="acme.com" value={domain} onChange={(e) => setDomain(e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-3 border-t border-border px-6 py-4">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>{saving ? 'Creating…' : 'Create company'}</Button>
        </div>
      </Card>
    </div>
  );
}
