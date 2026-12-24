'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Check, CheckCircle2, Layers, Pencil, Plus, Trash2, X } from 'lucide-react';

import { Badge, Button, IconButton, Input, Select } from '@/components/ui';
import {
  ApiError, departmentApi, departmentAdminApi, departmentCatalogApi, type CatalogEntry, type DepartmentDetail,
} from '@/lib/services';

const nameError = (name: string) =>
  name.trim().length < 2 || name.trim().length > 60 ? 'Enter a name between 2 and 60 characters.' : undefined;

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const CUSTOM = '__custom__';

const message = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback);

/**
 * Admin → Companies → company drawer: this company's departments. Add, rename and
 * delete here; each action saves on its own (independent of the drawer's
 * "Save changes", which covers the company details only). A department with
 * people in it is only deleted once they're moved or explicitly left unassigned.
 */
export function CompanyDepartments({ companyId, companyName }: { companyId: string; companyName: string }) {
  const [rows, setRows] = useState<DepartmentDetail[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  /** Catalogue entry id to add, or CUSTOM to type a company-only name. */
  const [pick, setPick] = useState<string>(CUSTOM);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; moveTo: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    departmentAdminApi.details(companyId)
      .then(setRows)
      .catch(() => setError('Could not load departments.'));
  }, [companyId]);
  useEffect(() => { setRows(null); load(); }, [load]);
  useEffect(() => {
    departmentCatalogApi.list().then((all) => setCatalog(all.filter((e) => e.active))).catch(() => setCatalog([]));
  }, []);

  // Standard departments this company doesn't have yet.
  const offered = catalog.filter((e) => !(rows ?? []).some((r) => r.catalogId === e.id));
  const startAdding = () => {
    setAdding(true);
    setEditing(null);
    setDeleting(null);
    setError(null);
    setPick(offered[0]?.id ?? CUSTOM);
  };
  const stopAdding = () => { setAdding(false); setNewName(''); setError(null); };

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((n) => (n === text ? null : n)), 2500);
  };

  const run = async (key: string, task: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setError(null);
    try {
      await task();
      load();
      flash(done);
      return true;
    } catch (e) {
      setError(message(e, 'Something went wrong. Please try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    if (pick !== CUSTOM) {
      const entry = catalog.find((e) => e.id === pick);
      if (!entry) return;
      if (await run('add', () => departmentCatalogApi.addToCompanies(entry.id, [companyId]), `${entry.name} was added.`)) {
        stopAdding();
      }
      return;
    }
    const invalid = nameError(newName);
    if (invalid) { setError(invalid); return; }
    const name = newName.trim().replace(/\s+/g, ' ');
    if (await run('add', () => departmentApi.create(name, companyId), `${name} was added.`)) {
      stopAdding();
    }
  };

  const rename = async () => {
    if (!editing) return;
    const invalid = nameError(editing.name);
    if (invalid) { setError(invalid); return; }
    const name = editing.name.trim().replace(/\s+/g, ' ');
    if (await run(editing.id, () => departmentAdminApi.rename(editing.id, name), `Renamed to ${name}.`)) {
      setEditing(null);
    }
  };

  const remove = async (d: DepartmentDetail) => {
    if (!deleting) return;
    const opts = d.members === 0 ? {}
      : deleting.moveTo === '' ? { unassign: true }
      : { moveTo: deleting.moveTo };
    const target = rows?.find((r) => r.id === deleting.moveTo)?.name;
    const done = d.members === 0 ? `${d.name} was removed from ${companyName}.`
      : target ? `${d.name} was removed from ${companyName}; ${plural(d.members, 'person')} moved to ${target}.`
      : `${d.name} was removed from ${companyName}; ${plural(d.members, 'person')} left without a department.`;
    if (await run(d.id, () => departmentAdminApi.remove(d.id, opts), done)) {
      setDeleting(null);
    }
  };

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />{error}
        </p>
      )}
      {notice && (
        <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-teal animate-fade-slide">
          <CheckCircle2 size={13} /> {notice}
        </p>
      )}

      {rows === null ? (
        <p className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">Loading…</p>
      ) : rows.length === 0 && !adding ? (
        <div className="rounded-cin border border-dashed border-border px-4 py-5 text-center">
          <p className="text-[12.5px] font-semibold text-text3">{companyName} has no departments yet.</p>
          <Button size="sm" className="mt-3" onClick={startAdding}><Plus size={13} /> Add the first department</Button>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-cin border border-border divide-y divide-border">
          {rows.map((d) => {
            const isEditing = editing?.id === d.id;
            const isDeleting = deleting?.id === d.id;
            const others = rows.filter((r) => r.id !== d.id);
            return (
              <li key={d.id} className="px-3.5 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-cin bg-violet/10 text-violet"><Layers size={14} /></span>
                  {isEditing ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Input
                        autoFocus value={editing.name} maxLength={60} aria-label={`New name for ${d.name}`}
                        onChange={(e) => setEditing({ id: d.id, name: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setEditing(null); }}
                      />
                      <IconButton aria-label="Save name" disabled={busy !== null} onClick={rename}><Check size={15} /></IconButton>
                      <IconButton aria-label="Cancel rename" disabled={busy !== null} onClick={() => setEditing(null)}><X size={15} /></IconButton>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-bold text-text">{d.name}</span>
                          {d.catalogId
                            ? <Badge tone="cyan">{d.standardName && d.standardName !== d.name ? `Standard: ${d.standardName}` : 'Standard'}</Badge>
                            : <Badge tone="neutral">Custom</Badge>}
                        </div>
                        <div className="text-[11.5px] font-semibold text-text3">
                          {d.members === 0 ? 'No members' : `${plural(d.members, 'member')} · ${plural(d.employees, 'employee')}`}
                        </div>
                      </div>
                      <IconButton aria-label={`Rename ${d.name}`} disabled={busy !== null}
                        onClick={() => { setDeleting(null); setError(null); setEditing({ id: d.id, name: d.name }); }}>
                        <Pencil size={14} />
                      </IconButton>
                      <IconButton aria-label={`Remove ${d.name} from ${companyName}`} disabled={busy !== null}
                        onClick={() => { setEditing(null); setError(null); setDeleting({ id: d.id, moveTo: others[0]?.id ?? '' }); }}>
                        <Trash2 size={14} />
                      </IconButton>
                    </>
                  )}
                </div>

                {isDeleting && (
                  <div className="mt-3 space-y-2.5 rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-3">
                    {d.members === 0 ? (
                      <p className="text-[12.5px] font-medium text-text2">Remove {d.name} from {companyName}? Nobody is assigned to it.</p>
                    ) : (
                      <>
                        <p className="text-[12.5px] font-medium text-text2">
                          {plural(d.members, 'person')} {d.members === 1 ? 'is' : 'are'} in {d.name}. Where should they go?
                        </p>
                        <Select value={deleting.moveTo} onChange={(e) => setDeleting({ id: d.id, moveTo: e.target.value })}
                          aria-label={`Move ${d.name} members to`}>
                          {others.map((o) => <option key={o.id} value={o.id}>Move to {o.name}</option>)}
                          <option value="">Leave them without a department</option>
                        </Select>
                      </>
                    )}
                    <div className="flex gap-2">
                      <Button size="sm" variant="danger" loading={busy === d.id} disabled={busy !== null} onClick={() => remove(d)}>
                        <Trash2 size={13} /> Remove from company
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setDeleting(null)}>Cancel</Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <div className="space-y-2 rounded-cin-lg border border-border p-3">
          <Select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Department to add">
            {offered.length > 0 && (
              <optgroup label="Standard departments">
                {offered.map((e) => <option key={e.id} value={e.id}>{e.name}{e.code ? ` (${e.code})` : ''}</option>)}
              </optgroup>
            )}
            <option value={CUSTOM}>A new department (not in this list)…</option>
          </Select>
          {pick === CUSTOM && (
            <Input
              autoFocus value={newName} maxLength={60} placeholder="e.g. Research" aria-label="New department name"
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') stopAdding(); }}
            />
          )}
          <div className="flex gap-2">
            <Button size="sm" loading={busy === 'add'} disabled={busy !== null} onClick={add}>Add</Button>
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={stopAdding}>Cancel</Button>
          </div>
        </div>
      ) : rows !== null && rows.length > 0 && (
        <Button size="sm" variant="secondary" onClick={startAdding}>
          <Plus size={13} /> Add department
        </Button>
      )}

      <p className="text-[11.5px] font-medium text-text3">
        Changes here save right away. Manage the standard list on the{' '}
        <Link href="/dashboard/admin/departments" className="font-bold text-cyan hover:underline">Departments</Link> page.
      </p>
    </div>
  );
}
