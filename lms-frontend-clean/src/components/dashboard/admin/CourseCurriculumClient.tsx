'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, Lock, ListOrdered, RotateCcw } from 'lucide-react';

import { Button, Card, IconButton, Select, Switch } from '@/components/ui';
import { companyApi, courseApi, type CompanyAssignmentRow, type CompanySectionConfig } from '@/lib/services';
import { ApiError } from '@/lib/services/http';

const plural = (n: number, word: string) =>
  `${n} ${n === 1 ? word : word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`}`;

export function CourseCurriculumClient({ courseSlug }: { courseSlug: string }) {
  const [companies, setCompanies] = useState<CompanyAssignmentRow[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [rows, setRows] = useState<CompanySectionConfig[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [granting, setGranting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reloadCompanies = () => courseApi.listCompanies(courseSlug).then(setCompanies).catch(() => setCompanies([]));
  useEffect(() => { reloadCompanies(); }, [courseSlug]);

  const company = companies.find((c) => c.companyId === companyId) ?? null;
  const assignedCount = companies.filter((c) => c.assigned).length;

  const [saved, setSaved] = useState<CompanySectionConfig[] | null>(null);

  const loadConfig = (id: string) => {
    setError(null);
    setNotice(null);
    courseApi.getCompanyConfig(courseSlug, id)
      .then((r) => { setRows(r); setSaved(r); })
      .catch(() => setError('Could not load this company’s curriculum.'));
  };

  useEffect(() => {
    if (!companyId || !company?.assigned) { setRows(null); setSaved(null); return; }
    loadConfig(companyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseSlug, companyId, company?.assigned]);

  const grantAccess = async () => {
    if (!companyId) return;
    setGranting(true);
    setError(null);
    try {
      await companyApi.assignCourse(companyId, courseSlug);
      await reloadCompanies();
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not grant access. Please try again.');
    } finally {
      setGranting(false);
    }
  };

  const dirty = rows !== null && saved !== null && JSON.stringify(rows) !== JSON.stringify(saved);

  const setEnabled = (position: number, enabled: boolean) => {
    setRows((prev) => prev && prev.map((r) => (r.position === position ? { ...r, enabled } : r)));
  };
  /** Move a lesson up or down in this company's order (stored as displayPosition 1..n). */
  const move = (position: number, dir: -1 | 1) => {
    setRows((prev) => {
      if (!prev) return prev;
      const order = [...prev].sort((a, b) => (a.displayPosition ?? a.position) - (b.displayPosition ?? b.position));
      const i = order.findIndex((r) => r.position === position);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= order.length) return prev;
      [order[i], order[j]] = [order[j], order[i]];
      const next = new Map(order.map((r, k) => [r.position, k + 1]));
      return prev.map((r) => ({ ...r, displayPosition: next.get(r.position) ?? r.displayPosition }));
    });
  };
  const includeAll = () => setRows((prev) => prev && prev.map((r) => ({ ...r, enabled: true })));
  const resetOrder = () => setRows((prev) => prev && prev.map((r) => ({ ...r, enabled: true, displayPosition: null })));

  const save = async () => {
    if (!rows || !companyId) return;
    if (!rows.some((r) => r.enabled)
      && !window.confirm('No lessons are included, so this series will be hidden from this company. Save anyway?')) return;
    setSaving(true);
    setError(null);
    try {
      await courseApi.updateCompanyConfig(courseSlug, companyId, rows);
      setSaved(rows);
      setNotice('Curriculum saved.');
    } catch {
      setError('Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const sorted = rows
    ? [...rows].sort((a, b) => (a.displayPosition ?? a.position) - (b.displayPosition ?? b.position))
    : [];

  return (
    <div id="course-curriculum" className="mt-10 space-y-4 scroll-mt-16">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-text">
          <ListOrdered size={18} className="text-violet" /> Curriculum by company
        </h2>
        <p className="mt-0.5 max-w-2xl text-[13px] font-medium text-text2">
          Pick a company to grant it access to this series, or to include/exclude lessons and reorder
          them for that company only. The video content stays shared either way.
          {companies.length > 0 && ` ${assignedCount} of ${plural(companies.length, 'company')} currently ${assignedCount === 1 ? 'has' : 'have'} this series.`}
        </p>
      </div>

      <Card padding="none">
        <div className="border-b border-border px-5 py-4">
          <Select
            value={companyId}
            onChange={(e) => {
              if (dirty && !window.confirm('Discard unsaved curriculum changes for this company?')) return;
              setCompanyId(e.target.value);
            }}
            className="max-w-xs"
            aria-label="Company"
          >
            <option value="">— Select company —</option>
            {companies.map((c) => (
              <option key={c.companyId} value={c.companyId}>{c.companyName}{c.assigned ? '' : ' (not granted)'}</option>
            ))}
          </Select>
        </div>

        {!companyId && (
          <p className="px-5 py-10 text-center text-[13px] font-medium text-text3">
            Select a company above to customize which lessons it sees and in what order.
          </p>
        )}

        {companyId && company && !company.assigned && (
          <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-cin-lg border border-amber/30 bg-amber/10 text-amber"><Lock size={18} /></span>
            <p className="text-[13.5px] font-bold text-text">{company.companyName} doesn’t have this series yet</p>
            <p className="max-w-sm text-[12.5px] font-medium text-text3">
              Grant access so its employees can see it, then customize the lesson order below.
            </p>
            {error && <p className="text-[12.5px] font-bold text-rose">{error}</p>}
            <Button size="sm" loading={granting} disabled={granting} onClick={grantAccess}>Grant access</Button>
          </div>
        )}

        {companyId && company?.assigned && (
          <>
            {error && (
              <div className="mx-5 mt-4 flex items-center gap-2 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
                <AlertCircle size={15} /> {error}
              </div>
            )}
            {notice && (
              <div className="mx-5 mt-4 flex items-center gap-2 rounded-cin border border-teal/30 bg-teal/10 px-4 py-3 text-[13px] font-semibold text-teal">
                <CheckCircle2 size={15} /> {notice}
              </div>
            )}

            {rows === null ? (
              <p className="px-5 py-6 text-center text-sm font-semibold text-text2">Loading…</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
                  <p className="text-[12px] font-bold text-text3">
                    {rows.filter((r) => r.enabled).length} of {plural(rows.length, 'lesson')} included for {company.companyName}
                  </p>
                  <div className="flex gap-1.5">
                    <Button type="button" size="sm" variant="ghost" onClick={includeAll} disabled={rows.every((r) => r.enabled)}>Include all</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={resetOrder}
                      disabled={rows.every((r) => r.enabled && r.displayPosition === null)}>
                      <RotateCcw size={13} /> Reset to series order
                    </Button>
                  </div>
                </div>
                <ul>
                  {sorted.map((r, i) => (
                    <li
                      key={r.position}
                      className={`flex items-center gap-3 px-5 py-2.5 ${i < sorted.length - 1 ? 'border-b border-border' : ''}`}
                    >
                      <span className="w-6 text-center text-[12px] font-extrabold tabular-nums text-text3">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-[13px] font-bold ${r.enabled ? 'text-text' : 'text-text3 line-through'}`}>{r.title}</div>
                        {(r.displayPosition ?? r.position) !== r.position && (
                          <div className="text-[11px] font-semibold text-text3">Lesson {r.position} in the series</div>
                        )}
                      </div>
                      <IconButton type="button" aria-label={`Move ${r.title} up`} className="h-8 w-8" disabled={i === 0}
                        onClick={() => move(r.position, -1)}><ArrowUp size={14} /></IconButton>
                      <IconButton type="button" aria-label={`Move ${r.title} down`} className="h-8 w-8" disabled={i === sorted.length - 1}
                        onClick={() => move(r.position, 1)}><ArrowDown size={14} /></IconButton>
                      <Switch checked={r.enabled} onChange={(v) => setEnabled(r.position, v)} aria-label={`Include ${r.title}`} />
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between border-t border-border px-5 py-4">
                  <p className="text-[12px] font-semibold text-text3">{dirty ? 'You have unsaved changes.' : 'Up to date.'}</p>
                  <Button type="button" loading={saving} disabled={saving || !dirty} onClick={save}>Save curriculum</Button>
                </div>
              </>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
