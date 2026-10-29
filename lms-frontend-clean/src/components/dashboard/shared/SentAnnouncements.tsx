'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, Ban, Building2, ChevronLeft, ChevronRight, Eye, Globe, History, Mail, Megaphone, Pencil, Search, Users,
} from 'lucide-react';

import { Badge, Button, Card, Drawer, Field, IconButton, Input, Select, Textarea, type BadgeTone } from '@/components/ui';
import { AUDIENCE_LABEL, relativeFromDate, type Audience, type Broadcast, type BroadcastRevision } from '@/data/notifications';
import { ApiError, notificationApi } from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

const AUDIENCES: Audience[] = ['all', 'employees', 'hr', 'admins'];
const AUDIENCE_TONE: Record<Audience, BadgeTone> = { all: 'cyan', employees: 'teal', hr: 'violet', admins: 'amber' };
const PAGE_SIZE = 10;
const TITLE_MAX = 120;
const MESSAGE_MAX = 2000;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * Announcements HR or an admin has sent, with how many people each reaches and how many
 * have opened it. Opening one shows its details, its earlier versions, and (for those who
 * may) lets them reword or withdraw it. Shared by the HR and admin Notifications pages.
 */
export function SentAnnouncements({ items, showCompany = false, onCompose, onChanged }: {
  items: Broadcast[];
  /** Admin: show which company each went to. */
  showCompany?: boolean;
  onCompose: () => void;
  /** After an edit or withdrawal: reload the list and show {@code message}. */
  onChanged: (message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [audience, setAudience] = useState<Audience | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((b) =>
      (!q || b.title.toLowerCase().includes(q) || b.message.toLowerCase().includes(q))
      && (audience === 'ALL' || b.audience === audience));
  }, [items, search, audience]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const selected = items.find((b) => b.id === selectedId) ?? null;
  const headers: [string, string][] = [
    ['Announcement', ''], ['Audience', ''], ...(showCompany ? [['Sent to', ''] as [string, string]] : []),
    ['Seen', 'text-right'], ['Sent by', ''], ['Sent', ''], ['', ''],
  ];

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="flex-1">
          <Input icon={Search} placeholder="Search announcements…" value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search announcements" />
        </div>
        <Select value={audience} onChange={(e) => { setAudience(e.target.value as Audience | 'ALL'); setPage(1); }} className="lg:w-48" aria-label="Filter by audience">
          <option value="ALL">All audiences</option>
          {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
        </Select>
      </div>

      {items.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Megaphone size={22} /></span>
          <p className="font-display text-[15px] font-extrabold text-text">No announcements yet</p>
          <p className="mt-1 text-[12.5px] font-medium text-text3">Announcements you send appear here and in their readers’ notifications.</p>
          <Button className="mt-4" onClick={onCompose}><Megaphone size={15} /> New announcement</Button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse">
            <thead>
              <tr className="border-b border-border bg-cyan/[0.02]">
                {headers.map(([h, a], i) => (
                  <th key={i} className={cn('px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3', a)}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={headers.length} className="px-5 py-12 text-center text-sm font-semibold text-text3">No announcements match these filters.</td></tr>
              ) : rows.map((b) => (
                <tr
                  key={b.id}
                  tabIndex={0}
                  onClick={() => setSelectedId(b.id)}
                  onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelectedId(b.id); } }}
                  className={cn(
                    'cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none',
                    b.withdrawnAt && 'opacity-60',
                  )}
                >
                  <td className="px-5 py-3.5">
                    <div className="flex max-w-[340px] items-center gap-2">
                      <span className="truncate text-[13.5px] font-bold text-text">{b.title}</span>
                      {b.withdrawnAt ? <Badge tone="neutral">Withdrawn</Badge> : b.editedAt ? <Badge tone="amber">Edited</Badge> : null}
                    </div>
                    <div className="max-w-[340px] truncate text-[11.5px] font-semibold text-text3">{b.message}</div>
                  </td>
                  <td className="px-5 py-3.5"><Badge tone={AUDIENCE_TONE[b.audience]}><Users size={11} /> {AUDIENCE_LABEL[b.audience]}</Badge></td>
                  {showCompany && (
                    <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">
                      {b.companyId
                        ? <span className="inline-flex items-center gap-1.5"><Building2 size={13} className="text-text3" />{b.companyName}</span>
                        : <span className="inline-flex items-center gap-1.5"><Globe size={13} className="text-text3" />All companies</span>}
                    </td>
                  )}
                  <td className="px-5 py-3.5 text-right">
                    <div className="text-[13px] font-bold tabular-nums text-text">
                      {b.seenCount ?? 0} <span className="font-semibold text-text3">of {b.recipients ?? 0}</span>
                    </div>
                    {b.emailRequested && <EmailChip b={b} />}
                  </td>
                  <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{b.sentByName ?? '—'}</td>
                  <td className="px-5 py-3.5 text-[12.5px] font-semibold text-text3">{relativeFromDate(b.sentAt)}</td>
                  <td className="px-5 py-3.5 text-right text-text3"><ChevronRight size={16} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {visible.length > 0 && <Pager current={current} pages={pages} total={visible.length} onPage={setPage} />}

      <AnnouncementDrawer
        key={selected ? `${selected.id}-${selected.editedAt ?? ''}-${selected.withdrawnAt ?? ''}` : 'none'}
        announcement={selected}
        onClose={() => setSelectedId(null)}
        onDone={(msg) => { setSelectedId(null); onChanged(msg); }}
      />
    </Card>
  );
}

function emailLabel(b: Broadcast): string {
  const sent = b.emailSent ?? 0;
  const failed = b.emailFailed ?? 0;
  if (sent + failed === 0) return 'Emailing…';
  return failed ? `${sent} emailed, ${failed} failed` : `${sent} emailed`;
}

function EmailChip({ b }: { b: Broadcast }) {
  const failed = (b.emailFailed ?? 0) > 0;
  return (
    <span className={cn('mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold', failed ? 'text-amber' : 'text-teal')}>
      <Mail size={11} /> {emailLabel(b)}
    </span>
  );
}

export function Pager({ current, pages, total, onPage }: { current: number; pages: number; total: number; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between border-t border-border px-5 py-3">
      <p className="text-[12px] font-bold text-text3">
        Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, total)} of {total}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-1.5">
          <IconButton aria-label="Previous page" className="h-8 w-8" disabled={current === 1} onClick={() => onPage(current - 1)}><ChevronLeft size={15} /></IconButton>
          <span className="px-2 text-[12px] font-bold text-text2">{current} / {pages}</span>
          <IconButton aria-label="Next page" className="h-8 w-8" disabled={current === pages} onClick={() => onPage(current + 1)}><ChevronRight size={15} /></IconButton>
        </div>
      )}
    </div>
  );
}

function Info({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn('rounded-cin border border-border bg-cyan-dimmer px-3.5 py-3', wide && 'col-span-2')}>
      <div className="mb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-text3">{label}</div>
      <div className="text-[13px] font-bold text-text">{children}</div>
    </div>
  );
}

/** One announcement: its details, earlier versions, and editing / withdrawing it. */
function AnnouncementDrawer({ announcement: a, onClose, onDone }: {
  announcement: Broadcast | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [title, setTitle] = useState(a?.title ?? '');
  const [message, setMessage] = useState(a?.message ?? '');
  const [busy, setBusy] = useState<'save' | 'withdraw' | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<BroadcastRevision[] | null>(null);

  useEffect(() => {
    if (!a || !a.revisionCount) return;
    let active = true;
    notificationApi.revisions(a.id).then((r) => { if (active) setHistory(r); }).catch(() => { if (active) setHistory([]); });
    return () => { active = false; };
  }, [a]);

  if (!a) return <Drawer open={false} onClose={onClose} title="" children={null} />;

  const editable = !!a.canManage && !a.withdrawnAt;
  const changed = title.trim() !== a.title || message.trim() !== a.message;
  const valid = title.trim().length > 0 && message.trim().length > 0;

  const run = async (kind: 'save' | 'withdraw', task: () => Promise<string>) => {
    setBusy(kind);
    setError(null);
    try {
      onDone(await task());
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  };

  const save = () => run('save', async () => {
    await notificationApi.updateBroadcast(a.id, { title: title.trim(), message: message.trim() });
    return `“${title.trim()}” was updated. Readers see it marked as edited.`;
  });
  const withdraw = () => run('withdraw', async () => {
    await notificationApi.withdrawBroadcast(a.id);
    return `“${a.title}” was withdrawn. It no longer shows in anyone’s notifications.`;
  });

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<span className="flex h-11 w-11 items-center justify-center rounded-cin-lg bg-cyan/10 text-cyan">{editable ? <Pencil size={19} /> : <Megaphone size={19} />}</span>}
      title={editable ? 'Edit announcement' : 'Announcement'}
      subtitle={`Sent ${formatDate(a.sentAt)}${a.sentByName ? ` by ${a.sentByName}` : ''}`}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>
          {editable && (
            <Button className="w-full" loading={busy === 'save'} disabled={!changed || !valid || busy !== null} onClick={save}>Save changes</Button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {error && (
          <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
          </div>
        )}
        {a.withdrawnAt && (
          <div className="flex gap-2.5 rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[12.5px] font-semibold text-text2">
            <Ban size={15} className="mt-0.5 shrink-0 text-text3" />
            Withdrawn {when(a.withdrawnAt)}{a.withdrawnByName ? ` by ${a.withdrawnByName}` : ''}. Readers no longer see it.
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Info label="Audience">{AUDIENCE_LABEL[a.audience]}{a.companyName ? ` · ${a.companyName}` : a.companyId ? '' : ' · All companies'}</Info>
          <Info label="Seen"><span className="inline-flex items-center gap-1.5"><Eye size={13} className="text-text3" />{a.seenCount ?? 0} of {plural(a.recipients ?? 0, 'person')}</span></Info>
          <Info label="Email" wide>{a.emailRequested ? emailLabel(a) : 'Not emailed (in-app only)'}</Info>
          {a.editedAt && (
            <Info label="Last edited" wide>{when(a.editedAt)}{a.editedByName ? ` by ${a.editedByName}` : ''}</Info>
          )}
        </div>

        {editable ? (
          <>
            <Field label="Title" error={title.trim() ? undefined : 'Required'}>
              <Input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Message" error={message.trim() ? undefined : 'Required'}>
              <Textarea rows={6} value={message} maxLength={MESSAGE_MAX} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            <p className="text-[12px] font-medium leading-relaxed text-text3">
              Readers see it marked as edited, and the earlier wording is kept below. Who it’s for can’t change once
              it’s sent: withdraw it and send a new one to reach other people.
              {a.emailRequested && ' Emailed copies keep the original wording.'}
            </p>
          </>
        ) : (
          <div className="space-y-1.5 rounded-cin border border-border px-4 py-3">
            <h3 className="font-display text-[14.5px] font-extrabold text-text">{a.title}</h3>
            <p className="whitespace-pre-line text-[12.5px] font-medium leading-relaxed text-text2">{a.message}</p>
          </div>
        )}

        {!!a.revisionCount && (
          <section className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">
              <History size={13} /> Earlier versions ({a.revisionCount})
            </h3>
            {history === null ? (
              <p className="text-[12.5px] font-semibold text-text3">Loading…</p>
            ) : (
              <ul className="space-y-2">
                {history.map((r, i) => (
                  <li key={i} className="rounded-cin border border-border px-3.5 py-3">
                    <div className="mb-1 text-[11px] font-bold text-text3">
                      Replaced {when(r.replacedAt)}{r.replacedByName ? ` by ${r.replacedByName}` : ''}
                    </div>
                    <div className="text-[13px] font-bold text-text">{r.title}</div>
                    <p className="mt-0.5 whitespace-pre-line text-[12px] font-medium text-text2">{r.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {editable && (
          <section className="rounded-cin-lg border border-rose/30 bg-rose/[0.05] p-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-rose">Withdraw announcement</h3>
            <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text3">
              Takes it out of everyone’s notifications. It stays here and in the activity log.
            </p>
            {confirmWithdraw ? (
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" variant="danger" loading={busy === 'withdraw'} disabled={busy !== null} onClick={withdraw}>
                  <Ban size={14} /> Yes, withdraw
                </Button>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirmWithdraw(false)}>Cancel</Button>
              </div>
            ) : (
              <Button size="sm" variant="danger" className="mt-3" onClick={() => setConfirmWithdraw(true)}>
                <Ban size={14} /> Withdraw
              </Button>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
}
