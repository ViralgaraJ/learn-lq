'use client';

import { useEffect, useState } from 'react';
import { Building2, Plus, Trash2, Users } from 'lucide-react';

import { Button, Card, IconButton, Input, PageHeader, Select } from '@/components/ui';
import type { EmployeeRecord } from '@/data/employees';
import { companyApi, departmentApi, employeeApi } from '@/lib/services';
import type { Company } from '@/types';

export default function AdminDepartmentsPage() {
  const [departments, setDepartments] = useState<string[] | null>(null);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState<string>('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const scope = companyId || undefined; // '' = all companies
  const load = () => departmentApi.list(scope).then(setDepartments);
  useEffect(() => {
    companyApi.list().then(setCompanies).catch(() => setCompanies([]));
  }, []);
  useEffect(() => {
    setDepartments(null);
    departmentApi.list(scope).then(setDepartments);
    employeeApi.list(scope).then(setEmployees).catch(() => setEmployees([]));
  }, [companyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const headcount = (dept: string) => employees.filter((e) => e.department === dept).length;

  const handleAdd = async () => {
    const n = name.trim();
    if (!n || !companyId) return;
    setSaving(true);
    await departmentApi.create(n, companyId);
    setName('');
    await load();
    setSaving(false);
  };

  const handleRemove = async (dept: string) => {
    if (!companyId) return;
    await departmentApi.remove(dept, companyId);
    load();
  };

  return (
    <div className="max-w-3xl space-y-6 py-1">
      <PageHeader
        title="Departments"
        subtitle="Departments are per-company. Pick a company to view and manage its departments."
        actions={
          <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="w-56" aria-label="Company">
            <option value="">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        }
      />

      <Card padding="lg" className="space-y-4">
        <h2 className="font-display text-base font-extrabold text-text">Add a department</h2>
        {!companyId && (
          <p className="text-[13px] font-medium text-text2">Select a company above to add or remove its departments.</p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            icon={Building2}
            placeholder="e.g. Customer Success"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            className="flex-1"
            disabled={!companyId}
          />
          <Button onClick={handleAdd} loading={saving} disabled={saving || !name.trim() || !companyId}>
            <Plus size={15} /> Add department
          </Button>
        </div>
      </Card>

      <Card padding="none">
        <div className="border-b border-border px-5 py-3 text-[12px] font-bold text-text3">
          {departments?.length ?? 0} department{departments?.length === 1 ? '' : 's'}
        </div>
        {departments === null ? (
          <p className="px-5 py-6 text-center text-sm font-semibold text-text2">Loading…</p>
        ) : (
          <ul>
            {departments.map((dept, idx) => (
              <li key={dept} className={idx < departments.length - 1 ? 'border-b border-border' : ''}>
                <div className="flex items-center gap-4 px-5 py-3.5">
                  <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-cin bg-cyan/10 text-cyan">
                    <Building2 size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-text">{dept}</div>
                    <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-text3">
                      <Users size={11} /> {headcount(dept)} employee{headcount(dept) === 1 ? '' : 's'}
                    </div>
                  </div>
                  <IconButton aria-label={`Remove ${dept}`} onClick={() => handleRemove(dept)} disabled={!companyId} className="text-rose/70 hover:text-rose disabled:opacity-40">
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
