'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ListOrdered } from 'lucide-react';

import { Button, Card, Select } from '@/components/ui';
import { companyApi, courseApi, type CompanySectionConfig } from '@/lib/services';
import type { Company } from '@/types';

export function CourseCurriculumClient({ courseSlug }: { courseSlug: string }) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [rows, setRows] = useState<CompanySectionConfig[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { companyApi.list().then(setCompanies).catch(() => setCompanies([])); }, []);

  useEffect(() => {
    if (!companyId) { setRows(null); return; }
    setError(null);
    setNotice(null);
    courseApi.getCompanyConfig(courseSlug, companyId).then(setRows).catch(() => setError('Could not load this company’s curriculum.'));
  }, [courseSlug, companyId]);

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
    <div className="mt-8 space-y-4">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-text">
          <ListOrdered size={18} className="text-violet" /> Curriculum by company
        </h2>
        <p className="mt-0.5 max-w-2xl text-[13px] font-medium text-text2">
          Pick a company to include or exclude lessons and reorder them — for that company only. The
          video content stays shared; this only changes what that company sees and in what order.
        </p>
      </div>

      <Card padding="none">
        <div className="border-b border-border px-5 py-4">
          <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="max-w-xs" aria-label="Company">
            <option value="">— Select company —</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>

        {companyId && (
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
                <div className="border-t border-border px-5 py-4">
                  <Button type="button" loading={saving} disabled={saving} onClick={save}>Save curriculum</Button>
                </div>
              </>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
