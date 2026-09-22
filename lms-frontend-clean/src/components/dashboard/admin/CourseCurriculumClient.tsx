'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, ListOrdered } from 'lucide-react';

import { Button, Card, Select } from '@/components/ui';
import { companyApi, courseApi, type CompanyAssignmentRow, type CompanySectionConfig } from '@/lib/services';
import { ApiError } from '@/lib/services/http';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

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
  const setOrder = (position: number, order: number) => {
    setRows((prev) => prev && prev.map((r) => (r.position === position ? { ...r, displayPosition: order } : r)));
  };

  const save = async () => {
    if (!rows || !companyId) return;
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
    <div id="course-curriculum" className="mt-10 space-y-4 scroll-mt-4">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-text">
          <ListOrdered size={18} className="text-violet" /> Curriculum by company
        </h2>
        <p className="mt-0.5 max-w-2xl text-[13px] font-medium text-text2">
          Pick a company to grant it access to this course, or to include/exclude lessons and reorder
          them for that company only. The video content stays shared either way.
          {companies.length > 0 && ` ${assignedCount} of ${plural(companies.length, 'company')} currently ${assignedCount === 1 ? 'has' : 'have'} this course.`}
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
            <p className="text-[13.5px] font-bold text-text">{company.companyName} doesn’t have this course yet</p>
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
                <ul>
                  {sorted.map((r, i) => (
                    <li
                      key={r.position}
                      className={`flex items-center gap-4 px-5 py-3 ${i < sorted.length - 1 ? 'border-b border-border' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={r.enabled}
                        onChange={(e) => setEnabled(r.position, e.target.checked)}
                        aria-label={`Include ${r.title}`}
                        className="h-4 w-4 rounded border-border2"
                      />
                      <span className={`flex-1 text-[13px] font-bold ${r.enabled ? 'text-text' : 'text-text3 line-through'}`}>
                        {r.title}
                      </span>
                      <label className="flex items-center gap-2 text-[11.5px] font-semibold text-text3">
                        Order
                        <input
                          type="number"
                          min={1}
                          value={r.displayPosition ?? r.position}
                          onChange={(e) => setOrder(r.position, Number(e.target.value))}
                          className="w-16 rounded-cin border border-border bg-panel px-2 py-1 text-[13px] text-text"
                        />
                      </label>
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
