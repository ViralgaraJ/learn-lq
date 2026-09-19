'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Briefcase, CheckCircle2, Laptop, MonitorSmartphone, Plus, Search, ShieldCheck, Trash2, Upload, User as UserIcon, Users, X } from 'lucide-react';

import {
  Avatar, Badge, Button, Card, Field, IconButton, Input, PageHeader, Select, StatCard,
  type BadgeTone, type StatTone,
} from '@/components/ui';
import { ApiError, companyApi, departmentApi, employeeApi, userApi, type BulkImportResult } from '@/lib/services';
import { deviceAdminApi, type DeviceView } from '@/lib/services/devices';
import { cn, formatDate } from '@/lib/utils';
import type { Company, User as LMSUser, UserRole, UserStatus } from '@/types';

const ROLE_LABEL: Record<UserRole, string> = { ADMIN: 'Admin', HR: 'HR', EMPLOYEE: 'Employee' };
const STATUS_LABEL: Record<UserStatus, string> = { ACTIVE: 'Active', INACTIVE: 'Inactive', PENDING: 'Pending' };
const ROLE_TONE: Record<UserRole, BadgeTone> = { ADMIN: 'amber', HR: 'cyan', EMPLOYEE: 'neutral' };
const STATUS_DOT: Record<UserStatus, string> = { ACTIVE: 'bg-teal text-teal', PENDING: 'bg-amber text-amber', INACTIVE: 'bg-text3 text-text3' };

const schema = z.object({
  fullName: z.string().min(2, 'At least 2 characters'),
  email: z.string().email('Enter a valid email'),
  department: z.string().optional(),
  role: z.enum(['HR', 'EMPLOYEE'] as const),
  companyId: z.string().min(1, 'Select a company'),
});
type RegisterFormValues = z.infer<typeof schema>;

// ─── Page ────────────────────────────────────────────────────────────────────

export function UserManagementClient() {
  const [users, setUsers] = useState<LMSUser[]>([]);
  const loadUsers = () => userApi.list().then(setUsers);
  useEffect(() => { loadUsers(); }, []);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<UserStatus | 'ALL'>('ALL');
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [devicesUser, setDevicesUser] = useState<LMSUser | null>(null);

  const companyOptions = useMemo(() => {
    const map = new Map<string, string>();
    users.forEach((u) => { if (u.companyId) map.set(u.companyId, u.companyName ?? u.companyId); });
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchSearch =
        !q ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department ?? '').toLowerCase().includes(q) ||
        (u.companyName ?? '').toLowerCase().includes(q);
      return matchSearch
        && (roleFilter === 'ALL' || u.role === roleFilter)
        && (statusFilter === 'ALL' || u.status === statusFilter)
        && (companyFilter === 'ALL' || u.companyId === companyFilter);
    });
  }, [users, search, roleFilter, statusFilter, companyFilter]);

  const miniStats: { icon: typeof Users; value: number; label: string; tone: StatTone }[] = [
    { icon: Users, value: users.length, label: 'Total Users', tone: 'cyan' },
    { icon: Briefcase, value: users.filter((u) => u.role === 'HR').length, label: 'HR Personnel', tone: 'violet' },
    { icon: UserIcon, value: users.filter((u) => u.role === 'EMPLOYEE').length, label: 'Employees', tone: 'teal' },
    { icon: CheckCircle2, value: users.filter((u) => u.status === 'ACTIVE').length, label: 'Active', tone: 'amber' },
  ];

  const handleSubmit = async (data: RegisterFormValues) => {
    setSubmitting(true);
    try {
      await userApi.create({
        fullName: data.fullName,
        email: data.email,
        role: data.role,
        department: data.department,
        companyId: data.companyId,
      });
      await loadUsers();
      setModalOpen(false);
      setNotice(`Invitation email sent to ${data.email}. They'll set their password from the link.`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="User Management"
        subtitle="Manage HR personnel and employee accounts"
        actions={
          <div className="flex gap-2.5">
            <Button size="lg" variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} />
              Import CSV
            </Button>
            <Button size="lg" onClick={() => setModalOpen(true)}>
              <Plus size={15} />
              Register User
            </Button>
          </div>
        }
      />

      {notice && (
        <div className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <CheckCircle2 size={16} className="flex-shrink-0" />
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {miniStats.map((stat) => (
          <StatCard key={stat.label} icon={stat.icon} value={stat.value} label={stat.label} tone={stat.tone} />
        ))}
      </div>

      <Card padding="none">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row">
          <div className="flex-1">
            <Input icon={Search} placeholder="Search by name, email, department…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
          </div>
          <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as UserRole | 'ALL')} className="sm:w-40">
            <option value="ALL">All Roles</option>
            <option value="ADMIN">Admin</option>
            <option value="HR">HR</option>
            <option value="EMPLOYEE">Employee</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as UserStatus | 'ALL')} className="sm:w-44">
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING">Pending</option>
            <option value="INACTIVE">Inactive</option>
          </Select>
          <Select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} className="sm:w-48" aria-label="Filter by company">
            <option value="ALL">All Companies</option>
            {companyOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>

        <div className="border-b border-border px-5 py-2.5 text-[12px] font-bold text-text3">
          {filtered.length} user{filtered.length !== 1 ? 's' : ''}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-border">
                {['User', 'Company', 'Role', 'Department', 'Status', 'Provider', 'Joined', ''].map((h) => (
                  <th key={h} className="px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm font-semibold text-text3">No users found</td>
                </tr>
              ) : (
                filtered.map((user) => <UserRow key={user.id} user={user} onManageDevices={() => setDevicesUser(user)} />)
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {modalOpen && (
        <RegisterUserModal onClose={() => setModalOpen(false)} onSubmit={handleSubmit} submitting={submitting} />
      )}
      {devicesUser && (
        <DeviceManagementModal user={devicesUser} onClose={() => setDevicesUser(null)} />
      )}
      {importOpen && (
        <AdminImportCsvModal
          onClose={() => setImportOpen(false)}
          onImported={(result) => {
            loadUsers();
            setNotice(`Imported ${result.created} employee${result.created === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped} skipped — see details)` : ''}.`);
          }}
        />
      )}
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function UserRow({ user, onManageDevices }: { user: LMSUser; onManageDevices: () => void }) {
  return (
    <tr className="border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer">
      <td className="px-5 py-3.5">
        <div className="flex items-center gap-3">
          <Avatar name={user.fullName} size="sm" />
          <div>
            <div className="text-[13px] font-bold text-text">{user.fullName}</div>
            <div className="text-[11.5px] font-semibold text-text3">{user.email}</div>
          </div>
        </div>
      </td>
      <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">{user.companyName ?? '—'}</td>
      <td className="px-5 py-3.5">
        <Badge tone={ROLE_TONE[user.role]}>{ROLE_LABEL[user.role]}</Badge>
      </td>
      <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">{user.department ?? '—'}</td>
      <td className="px-5 py-3.5">
        <div className="inline-flex items-center gap-2 text-[12.5px] font-bold">
          <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[user.status].split(' ')[0])} />
          <span className={STATUS_DOT[user.status].split(' ')[1]}>{STATUS_LABEL[user.status]}</span>
        </div>
      </td>
      <td className="px-5 py-3.5 text-[12px] font-semibold capitalize text-text3">{user.oauthProvider ?? '—'}</td>
      <td className="px-5 py-3.5 text-[12px] font-semibold text-text3">{formatDate(user.createdAt)}</td>
      <td className="px-5 py-3.5">
        <IconButton aria-label={`Manage ${user.fullName}'s devices`} onClick={onManageDevices}><MonitorSmartphone size={16} /></IconButton>
      </td>
    </tr>
  );
}

interface RegisterUserModalProps {
  onClose: () => void;
  onSubmit: (data: RegisterFormValues) => Promise<void>;
  submitting: boolean;
}

function RegisterUserModal({ onClose, onSubmit, submitting }: RegisterUserModalProps) {
  const { register, handleSubmit, watch, formState: { errors } } = useForm<RegisterFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { role: 'HR', companyId: '' },
  });
  const selectedRole = watch('role');
  const selectedCompany = watch('companyId');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  useEffect(() => { companyApi.list().then(setCompanies).catch(() => setCompanies([])); }, []);
  // Departments are per-company — load them for the chosen company.
  useEffect(() => {
    if (!selectedCompany) { setDepartments([]); return; }
    departmentApi.list(selectedCompany).then(setDepartments).catch(() => setDepartments([]));
  }, [selectedCompany]);

  return (
    <div
      role="dialog"
      aria-modal
      className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <Card glow padding="none" className="w-full max-w-[480px] animate-panel-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <div>
            <h3 className="font-display text-lg font-extrabold text-text">Register New User</h3>
            <p className="mt-0.5 text-[12.5px] font-medium text-text2">Add an HR or Employee account to your organization</p>
          </div>
          <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 px-6 py-5">
          <fieldset>
            <legend className="mb-2 block text-[12px] font-bold uppercase tracking-wider text-text2">Role</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {(['HR', 'EMPLOYEE'] as const).map((r) => {
                const isSelected = selectedRole === r;
                return (
                  <label
                    key={r}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 rounded-cin border px-4 py-3 text-[13px] font-bold transition-all',
                      isSelected ? 'border-border2 bg-cyan-dim text-cyan shadow-glow' : 'border-border text-text2 hover:border-border2',
                    )}
                  >
                    <input type="radio" value={r} {...register('role')} className="sr-only" />
                    {r === 'HR' ? <Briefcase size={15} /> : <UserIcon size={15} />}
                    {r === 'HR' ? 'HR Personnel' : 'Employee'}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <Field label="Full Name" error={errors.fullName?.message}>
            <Input type="text" placeholder="John Doe" invalid={!!errors.fullName} {...register('fullName')} />
          </Field>

          <Field label="Work Email" error={errors.email?.message}>
            <Input type="email" placeholder="john.doe@company.com" invalid={!!errors.email} {...register('email')} />
          </Field>

          <Field label="Company" error={errors.companyId?.message}>
            <Select {...register('companyId')}>
              <option value="">— Select company —</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>

          <Field label="Department (optional)">
            <Select {...register('department')} disabled={!selectedCompany}>
              <option value="">{selectedCompany ? '— Select department —' : 'Pick a company first'}</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </Field>

          <div className="rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[12.5px] font-medium leading-relaxed text-text2">
            <strong className="text-amber">Note:</strong> A registration invitation will be sent
            to the user&apos;s work email. They must sign in using the matching Google or Microsoft account.
          </div>

          <div className="flex gap-2.5 pt-1">
            <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="w-full" loading={submitting} disabled={submitting}>
              {!submitting && <ShieldCheck size={15} />}
              {submitting ? 'Registering…' : 'Register User'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

const CSV_TEMPLATE = 'fullName,email,department,joinedAt\nJane Smith,jane@company.com,Engineering,2026-01-15\n';

function downloadCsvTemplate() {
  const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'employee-import-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function AdminImportCsvModal({ onClose, onImported }: { onClose: () => void; onImported: (result: BulkImportResult) => void }) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => { companyApi.list().then(setCompanies).catch(() => setCompanies([])); }, []);

  const submit = async () => {
    if (!companyId) return setError('Select which company these employees belong to.');
    if (!file) return setError('Choose a CSV file first.');
    setError(null);
    setImporting(true);
    try {
      const res = await employeeApi.bulkImport(file, companyId);
      setResult(res);
      onImported(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed. Please try again.');
    } finally {
      setImporting(false);
    }
  };

  const failures = result?.rows.filter((r) => !r.created) ?? [];

  return (
    <div role="dialog" aria-modal className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-6 backdrop-blur-sm" onClick={onClose}>
      <Card glow padding="none" className="w-full max-w-[520px] animate-panel-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <div>
            <h3 className="font-display text-lg font-extrabold text-text">Import employees from CSV</h3>
            <p className="mt-0.5 text-[12.5px] font-medium text-text2">Creates Employee accounts (not HR/Admin) in the selected company.</p>
          </div>
          <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="space-y-4 px-6 py-5">
          {error && <div className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</div>}

          {!result && (
            <>
              <Field label="Company">
                <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                  <option value="">— Select company —</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <p className="text-[12.5px] font-medium text-text2">
                Columns: <code className="rounded bg-cyan-dimmer px-1.5 py-0.5 text-[11.5px]">fullName, email, department, joinedAt</code> (joinedAt is optional — defaults to today).{' '}
                <button type="button" onClick={downloadCsvTemplate} className="font-bold text-cyan hover:underline">Download template</button>
              </p>
              <Field label="CSV file">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-cin border border-border bg-panel px-3 py-2.5 text-[13px] text-text2 file:mr-3 file:rounded-cin file:border-0 file:bg-cyan/15 file:px-3 file:py-1.5 file:text-[12.5px] file:font-bold file:text-cyan"
                />
              </Field>
            </>
          )}

          {result && (
            <div className="space-y-3">
              <div className="flex gap-3">
                <div className="flex-1 rounded-cin-lg border border-teal/30 bg-ok-dim px-4 py-3 text-center">
                  <div className="font-display text-xl font-extrabold text-teal">{result.created}</div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-teal/80">Created</div>
                </div>
                <div className="flex-1 rounded-cin-lg border border-amber/30 bg-amber/10 px-4 py-3 text-center">
                  <div className="font-display text-xl font-extrabold text-amber">{result.skipped}</div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-amber/80">Skipped</div>
                </div>
              </div>
              {failures.length > 0 && (
                <div className="max-h-56 overflow-y-auto rounded-cin border border-border">
                  <table className="w-full text-left text-[12px]">
                    <thead className="sticky top-0 bg-panel text-[10.5px] font-extrabold uppercase tracking-wide text-text3">
                      <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Reason</th></tr>
                    </thead>
                    <tbody>
                      {failures.map((r) => (
                        <tr key={r.row} className="border-t border-border">
                          <td className="px-3 py-2 text-text3">{r.row}</td>
                          <td className="px-3 py-2 text-text2">{r.email ?? '—'}</td>
                          <td className="px-3 py-2 text-rose">{r.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            {result ? (
              <Button type="button" className="w-full" onClick={onClose}>Done</Button>
            ) : (
              <>
                <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
                <Button type="button" className="w-full" loading={importing} disabled={importing || !file || !companyId} onClick={submit}>
                  {!importing && <Upload size={15} />} Import
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function DeviceManagementModal({ user, onClose }: { user: LMSUser; onClose: () => void }) {
  const [devices, setDevices] = useState<DeviceView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const load = () => deviceAdminApi.devicesForUser(user.id).then(setDevices).catch(() => setError('Could not load devices.'));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const revoke = async (deviceId: string) => {
    setRevokingId(deviceId);
    setError(null);
    try {
      await deviceAdminApi.revokeDevice(user.id, deviceId);
      await load();
    } catch {
      setError('Could not sign out that device.');
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div role="dialog" aria-modal className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-6 backdrop-blur-sm" onClick={onClose}>
      <Card glow padding="none" className="w-full max-w-[480px] animate-panel-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-6 py-5">
          <div>
            <h3 className="font-display text-lg font-extrabold text-text">{user.fullName}&apos;s devices</h3>
            <p className="mt-0.5 text-[12.5px] font-medium text-text2">Signing a device out is immediate — no approval needed.</p>
          </div>
          <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="max-h-[60vh] overflow-y-auto px-6 py-5">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
              <AlertCircle size={15} /> {error}
            </div>
          )}
          {devices === null ? (
            <p className="py-6 text-center text-sm font-semibold text-text2">Loading…</p>
          ) : devices.length === 0 ? (
            <p className="py-6 text-center text-sm font-semibold text-text2">No signed-in devices.</p>
          ) : (
            <ul className="space-y-2">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 rounded-cin border border-border p-3">
                  <Laptop size={16} className="flex-shrink-0 text-text3" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold text-text">{d.label}</div>
                    <div className="text-[11px] font-semibold text-text3">
                      {d.ip ? `${d.ip} · ` : ''}Last active {new Date(d.lastActiveAt).toLocaleString()}
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    loading={revokingId === d.id}
                    disabled={revokingId !== null}
                    onClick={() => revoke(d.id)}
                  >
                    <Trash2 size={14} /> Sign out
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
