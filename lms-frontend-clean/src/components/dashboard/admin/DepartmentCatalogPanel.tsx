'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, Archive, Building2, CheckCircle2, ChevronRight, Layers, Plus, RotateCcw, Save, Search, Star, Trash2,
} from 'lucide-react';

import { Badge, Button, Card, Drawer, Field, IconButton, Input, Select, Switch } from '@/components/ui';
import {
  ApiError, departmentAdminApi, departmentCatalogApi,
  type CatalogCompanyUse, type CatalogEntry, type DepartmentDetail,
} from '@/lib/services';
import { cn } from '@/lib/utils';

export interface CatalogCompanyOption { id: string; name: string }

const plural = (n: number, w: string, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
const errorText = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback);
const nameError = (name: string) =>
  name.trim().length < 2 || name.trim().length > 60 ? 'Enter a name between 2 and 60 characters.' : undefined;
const codeError = (code: string) =>
  code.trim() && !/^[A-Za-z0-9_-]{1,12}$/.test(code.trim()) ? 'Up to 12 letters, digits, - or _.' : undefined;

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
      <AlertCircle size={15} className="mt-0.5 shrink-0" />{children}
    </div>
  );
}

/**
 * Admin → Departments → Catalogue: the standard departments shared by every
 * company. Each can be added to many companies at once; archiving keeps every
 * company's existing department but stops offering it.
 */
export function DepartmentCatalogPanel({ companies, createOpen, onCreateClose, onChanged }: {
  /** Active companies, for "add to companies". */
  companies: CatalogCompanyOption[];
  createOpen: boolean;
  onCreateClose: () => void;
  /** Something changed that the "By company" view should reflect. */
  onChanged: (message: string) => void;
}) {
  const [entries, setEntries] = useState<CatalogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(() => {
    departmentCatalogApi.list().then(setEntries).catch(() => setError('Could not load the department catalogue.'));
  }, []);
  useEffect(load, [load]);

  const changed = (message: string) => {
    load();
    onChanged(message);
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (entries ?? []).filter((e) => (showArchived || e.active)
      && (!q || e.name.toLowerCase().includes(q) || (e.code ?? '').toLowerCase().includes(q)));
  }, [entries, search, showArchived]);
  const archivedCount = (entries ?? []).filter((e) => !e.active).length;
  const selected = entries?.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      {error && <Alert>{error}</Alert>}

      <Card padding="md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex-1">
            <Input icon={Search} placeholder="Search standard departments or codes…" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search standard departments" />
          </div>
          {archivedCount > 0 && (
            <label className="flex items-center gap-2 text-[12.5px] font-bold text-text2">
              <Switch checked={showArchived} onChange={setShowArchived} aria-label="Show archived" />
              Show archived ({archivedCount})
            </label>
          )}
        </div>
      </Card>

      <Card padding="none" className="overflow-hidden">
        {entries === null ? (
          <p className="px-5 py-10 text-center text-sm font-semibold text-text3">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm font-semibold text-text3">
            {entries.length === 0 ? 'No standard departments yet.' : 'Nothing matches.'}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(e.id)}
                  className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none"
                >
                  <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-cin',
                    e.active ? 'bg-cyan/10 text-cyan' : 'bg-white/[0.04] text-text3')}>
                    <Layers size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={cn('truncate text-[13.5px] font-bold', e.active ? 'text-text' : 'text-text3')}>{e.name}</span>
                      {e.code && <Badge tone="neutral">{e.code}</Badge>}
                      {e.isDefault && <Badge tone="violet"><Star size={10} /> Default</Badge>}
                      {!e.active && <Badge tone="neutral">Archived</Badge>}
                    </span>
                    <span className="block text-[11.5px] font-semibold text-text3">
                      {e.companies.length === 0 ? 'Not used by any company yet'
                        : `${plural(e.companies.length, 'company', 'companies')} · ${plural(e.totalMembers, 'member')}`}
                    </span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-text3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <EntryDrawer
        key={selected?.id ?? 'none'}
        entry={selected}
        companies={companies}
        onClose={() => setSelectedId(null)}
        onChanged={changed}
      />

      <CreateEntryDrawer
        open={createOpen}
        onClose={onCreateClose}
        onCreated={(msg) => { onCreateClose(); changed(msg); }}
      />
    </div>
  );
}

// ─── Create ──────────────────────────────────────────────────────────────────

function CreateEntryDrawer({ open, onClose, onCreated }: {
  open: boolean; onClose: () => void; onCreated: (message: string) => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; code?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const close = () => {
    setName(''); setCode(''); setDescription(''); setIsDefault(false); setErrors({}); setError(null);
    onClose();
  };

  const submit = async () => {
    const e = { name: nameError(name), code: codeError(code) };
    setErrors(e);
    if (e.name || e.code) return;
    setSaving(true);
    setError(null);
    try {
      await departmentCatalogApi.create({
        name: name.trim(), code: code.trim() || undefined, description: description.trim() || undefined, isDefault,
      });
      const created = name.trim();
      close();
      onCreated(`${created} was added to the catalogue. Add it to companies from its details.`);
    } catch (err) {
      setError(errorText(err, 'Could not create the standard department.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={close}
      title="New standard department"
      subtitle="Defined once, then added to any number of companies."
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><Layers size={20} /></span>}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={close}>Cancel</Button>
          <Button className="w-full" loading={saving} disabled={saving} onClick={submit}>Create</Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <Field label="Name" error={errors.name}>
          <Input value={name} maxLength={60} placeholder="e.g. Legal" invalid={!!errors.name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Code" hint="Optional short code for exports, e.g. LEG." error={errors.code}>
          <Input value={code} maxLength={12} placeholder="LEG" invalid={!!errors.code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </Field>
        <Field label="Description" hint="Optional.">
          <Input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <label className="flex items-start gap-3 rounded-cin-lg border border-border px-4 py-3">
          <Switch checked={isDefault} onChange={setIsDefault} aria-label="Default for new companies" />
          <span>
            <span className="block text-[13px] font-bold text-text">Default for new companies</span>
            <span className="block text-[12px] font-medium text-text3">Pre-ticked when a company is created.</span>
          </span>
        </label>
      </div>
    </Drawer>
  );
}

// ─── Details: edit, companies, archive ───────────────────────────────────────

function EntryDrawer({ entry, companies, onClose, onChanged }: {
  entry: CatalogEntry | null;
  companies: CatalogCompanyOption[];
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const [name, setName] = useState(entry?.name ?? '');
  const [code, setCode] = useState(entry?.code ?? '');
  const [description, setDescription] = useState(entry?.description ?? '');
  const [isDefault, setIsDefault] = useState(entry?.isDefault ?? false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ use: CatalogCompanyUse; siblings: DepartmentDetail[]; moveTo: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!entry) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const using = new Set(entry.companies.map((c) => c.companyId));
  const available = companies.filter((c) => !using.has(c.id));
  const dirty = name.trim() !== entry.name || (code.trim() || '') !== (entry.code ?? '')
    || (description.trim() || '') !== (entry.description ?? '') || isDefault !== entry.isDefault;
  const errs = { name: nameError(name), code: codeError(code) };

  const run = async (key: string, task: () => Promise<string>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const message = await task();
      setNotice(message);
      onChanged(message);
      return true;
    } catch (e) {
      setError(errorText(e, 'Something went wrong. Please try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    if (errs.name || errs.code) return;
    run('save', async () => {
      await departmentCatalogApi.update(entry.id, {
        name: name.trim(), code: code.trim(), description: description.trim(), isDefault,
      });
      return name.trim() !== entry.name
        ? `Renamed to ${name.trim()}. Companies that kept the standard name were renamed too.`
        : `${entry.name} saved.`;
    });
  };

  const addToCompanies = async () => {
    const ids = Array.from(picked);
    const ok = await run('add', async () => {
      const r = await departmentCatalogApi.addToCompanies(entry.id, ids);
      const parts = [
        r.added && `added to ${plural(r.added, 'company', 'companies')}`,
        r.linked && `linked to the existing ${entry.name} of ${plural(r.linked, 'company', 'companies')}`,
        r.alreadyHad && `${plural(r.alreadyHad, 'company', 'companies')} already had it`,
      ].filter(Boolean);
      return `${entry.name}: ${parts.join(', ')}.`;
    });
    if (ok) setPicked(new Set());
  };

  const startRemove = async (use: CatalogCompanyUse) => {
    setError(null);
    if (use.members === 0) {
      setRemoving({ use, siblings: [], moveTo: '' });
      return;
    }
    try {
      const siblings = (await departmentAdminApi.details(use.companyId)).filter((d) => d.id !== use.departmentId);
      setRemoving({ use, siblings, moveTo: siblings[0]?.id ?? '' });
    } catch (e) {
      setError(errorText(e, 'Could not load that company’s departments.'));
    }
  };

  const confirmRemove = async () => {
    if (!removing) return;
    const { use, moveTo } = removing;
    const target = removing.siblings.find((s) => s.id === moveTo)?.name;
    const ok = await run(`rm-${use.companyId}`, async () => {
      await departmentCatalogApi.removeFromCompany(entry.id, use.companyId,
        use.members === 0 ? {} : moveTo ? { moveTo } : { unassign: true });
      return use.members === 0 ? `${entry.name} removed from ${use.companyName}.`
        : target ? `${entry.name} removed from ${use.companyName}; ${plural(use.members, 'person', 'people')} moved to ${target}.`
        : `${entry.name} removed from ${use.companyName}; ${plural(use.members, 'person', 'people')} left without a department.`;
    });
    if (ok) setRemoving(null);
  };

  const toggleArchive = () => run('archive', async () => {
    if (entry.active) {
      await departmentCatalogApi.archive(entry.id);
      return `${entry.name} archived. Companies keep their department; it’s no longer offered.`;
    }
    await departmentCatalogApi.update(entry.id, { active: true });
    return `${entry.name} restored.`;
  });

  const deleteForGood = () => run('delete', async () => {
    await departmentCatalogApi.deletePermanently(entry.id);
    return `${entry.name} deleted from the catalogue.`;
  });

  const togglePick = (id: string) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan"><Layers size={20} /></span>}
      title={entry.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span>Standard department</span>
          {entry.code && <Badge tone="neutral">{entry.code}</Badge>}
          {!entry.active && <Badge tone="neutral">Archived</Badge>}
        </span>
      }
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>
          <Button className="w-full" loading={busy === 'save'} disabled={!dirty || !!errs.name || !!errs.code || busy !== null} onClick={save}>
            <Save size={14} /> Save changes
          </Button>
        </div>
      }
    >
      <div className="space-y-7">
        {error && <Alert>{error}</Alert>}
        {notice && (
          <p className="flex items-start gap-2 rounded-cin border border-teal/30 bg-teal/10 px-4 py-3 text-[13px] font-semibold text-teal">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />{notice}
          </p>
        )}

        {/* Companies using it */}
        <section>
          <h3 className="mb-3 text-[12px] font-extrabold uppercase tracking-wider text-text2">
            Used by {plural(entry.companies.length, 'company', 'companies')}
          </h3>
          {entry.companies.length === 0 ? (
            <p className="rounded-cin border border-dashed border-border px-4 py-5 text-center text-[12.5px] font-semibold text-text3">
              {entry.active
                ? 'No company has this department yet. Add it below.'
                : 'No company has this department. Restore it below to add it to companies, or delete it.'}
            </p>
          ) : (
            <ul className="overflow-hidden rounded-cin border border-border divide-y divide-border">
              {entry.companies.map((u) => (
                <li key={u.companyId} className="px-3.5 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-cin bg-violet/10 text-violet"><Building2 size={14} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-text">{u.companyName}</div>
                      <div className="text-[11.5px] font-semibold text-text3">
                        {u.members === 0 ? 'No members' : plural(u.members, 'member')}
                        {u.localName !== entry.name && ` · called “${u.localName}” here`}
                      </div>
                    </div>
                    <IconButton aria-label={`Remove ${entry.name} from ${u.companyName}`} disabled={busy !== null}
                      onClick={() => startRemove(u)}>
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                  {removing?.use.companyId === u.companyId && (
                    <div className="mt-3 space-y-2.5 rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-3">
                      {u.members === 0 ? (
                        <p className="text-[12.5px] font-medium text-text2">Remove {entry.name} from {u.companyName}?</p>
                      ) : (
                        <>
                          <p className="text-[12.5px] font-medium text-text2">
                            {plural(u.members, 'person', 'people')} at {u.companyName} {u.members === 1 ? 'is' : 'are'} in it. Where should they go?
                          </p>
                          <Select value={removing.moveTo} onChange={(e) => setRemoving({ ...removing, moveTo: e.target.value })}
                            aria-label="Move members to">
                            {removing.siblings.map((s) => <option key={s.id} value={s.id}>Move to {s.name}</option>)}
                            <option value="">Leave them without a department</option>
                          </Select>
                        </>
                      )}
                      <div className="flex gap-2">
                        <Button size="sm" variant="danger" loading={busy === `rm-${u.companyId}`} disabled={busy !== null} onClick={confirmRemove}>
                          <Trash2 size={13} /> Remove
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setRemoving(null)}>Cancel</Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Add to companies */}
        {entry.active && (
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Add to companies</h3>
              {available.length > 1 && (
                <button type="button" className="text-[12px] font-extrabold text-cyan hover:underline"
                  onClick={() => setPicked(picked.size === available.length ? new Set() : new Set(available.map((c) => c.id)))}>
                  {picked.size === available.length ? 'Clear' : 'Select all'}
                </button>
              )}
            </div>
            {available.length === 0 ? (
              <p className="text-[12.5px] font-semibold text-text3">Every active company already has {entry.name}.</p>
            ) : (
              <>
                <ul className="max-h-60 overflow-y-auto rounded-cin border border-border divide-y divide-border">
                  {available.map((c) => (
                    <li key={c.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 hover:bg-cyan-dimmer">
                        <input type="checkbox" className="h-4 w-4 accent-cyan" checked={picked.has(c.id)} onChange={() => togglePick(c.id)} />
                        <span className="text-[13px] font-bold text-text">{c.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <Button size="sm" className="mt-3" loading={busy === 'add'} disabled={picked.size === 0 || busy !== null} onClick={addToCompanies}>
                  <Plus size={13} /> Add to {picked.size || ''} {picked.size === 1 ? 'company' : 'companies'}
                </Button>
                <p className="mt-2 text-[11.5px] font-medium text-text3">
                  If a company already made its own “{entry.name}”, that one is linked instead of creating a duplicate.
                </p>
              </>
            )}
          </section>
        )}

        {/* Edit */}
        <section className="space-y-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Details</h3>
          <Field label="Name" error={errs.name}
            hint="Renaming also renames it at every company that kept the standard name.">
            <Input value={name} maxLength={60} invalid={!!errs.name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Code" error={errs.code}>
            <Input value={code} maxLength={12} invalid={!!errs.code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          </Field>
          <Field label="Description">
            <Input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          {entry.active && (
            <label className="flex items-start gap-3 rounded-cin-lg border border-border px-4 py-3">
              <Switch checked={isDefault} onChange={setIsDefault} aria-label="Default for new companies" />
              <span>
                <span className="block text-[13px] font-bold text-text">Default for new companies</span>
                <span className="block text-[12px] font-medium text-text3">Pre-ticked when a company is created.</span>
              </span>
            </label>
          )}
        </section>

        {/* Archive / restore */}
        <section className="rounded-cin-lg border border-border p-4">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">{entry.active ? 'Archive' : 'Restore'}</h3>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
            {entry.active
              ? 'Stops offering it for new companies and “add department”. Companies that have it keep it, with their people.'
              : 'Offers it again for new companies and “add department”.'}
          </p>
          <Button size="sm" variant={entry.active ? 'danger' : 'secondary'} className="mt-3" loading={busy === 'archive'}
            disabled={busy !== null} onClick={toggleArchive}>
            {entry.active ? <><Archive size={14} /> Archive</> : <><RotateCcw size={14} /> Restore</>}
          </Button>
        </section>

        {/* Delete for good: only while no company uses it */}
        {entry.companies.length === 0 && (
          <section className="rounded-cin-lg border border-rose/30 p-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-rose">Delete</h3>
            <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text2">
              No company uses {entry.name}, so it can be removed from the catalogue for good. This can’t be undone.
            </p>
            {confirmDelete ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] font-bold text-text">Delete {entry.name} permanently?</span>
                <Button size="sm" variant="danger" loading={busy === 'delete'} disabled={busy !== null} onClick={deleteForGood}>
                  <Trash2 size={14} /> Yes, delete
                </Button>
                <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => setConfirmDelete(false)}>Cancel</Button>
              </div>
            ) : (
              <Button size="sm" variant="danger" className="mt-3" disabled={busy !== null} onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} /> Delete from catalogue
              </Button>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
}

