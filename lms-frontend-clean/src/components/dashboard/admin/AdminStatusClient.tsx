'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';

import { Badge, Button, Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { noticeLabel } from '@/components/status/StatusPageClient';
import { ApiError } from '@/lib/services';
import {
  STATUS_LIMITS, announcedInTime, statusApi, type NoticeImpact, type NoticeKind, type StatusNotice,
} from '@/lib/services/status';
import { formatDateTime } from '@/lib/utils';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

/** Admin: post incidents and planned maintenance to the public status page, and follow them up. */
export function AdminStatusClient() {
  const [notices, setNotices] = useState<StatusNotice[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const load = useCallback(() => {
    statusApi.list().then(setNotices).catch((e) => setFailure(errorText(e)));
  }, []);
  useEffect(() => { load(); }, [load]);

  const open = (notices ?? []).filter((n) => !n.endedAt);
  const closed = (notices ?? []).filter((n) => n.endedAt);

  return (
    <div className="space-y-5 py-1">
      <PageHeader
        title="Status page"
        subtitle="Tell everyone about incidents and planned maintenance. Posts appear on the public status page and as a banner on every dashboard."
        actions={(
          <a href="/status" target="_blank" rel="noreferrer">
            <Button variant="secondary"><ExternalLink size={15} /> Open status page</Button>
          </a>
        )}
      />
      {failure && (
        <div role="alert" className="rounded-cin-lg border border-rose/30 bg-rose/10 px-4 py-3 text-sm font-semibold text-rose">{failure}</div>
      )}

      <NewNoticeForm onCreated={load} />

      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-text3">Open</h2>
        {notices === null ? <p className="text-sm font-semibold text-text2">Loading…</p>
          : open.length === 0 ? <p className="text-sm font-semibold text-text3">Nothing open. The status page shows the live checks only.</p>
            : open.map((n) => <NoticeRow key={n.id} notice={n} onChanged={load} />)}
      </section>

      {closed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-text3">Closed in the last 90 days</h2>
          {closed.map((n) => <NoticeRow key={n.id} notice={n} onChanged={load} />)}
        </section>
      )}
    </div>
  );
}

function NewNoticeForm({ onCreated }: { onCreated: () => void }) {
  const [kind, setKind] = useState<NoticeKind>('INCIDENT');
  const [impact, setImpact] = useState<NoticeImpact>('DEGRADED');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maintenance = kind === 'MAINTENANCE';
  const startIso = startsAt ? new Date(startsAt).toISOString() : '';
  const lateNotice = maintenance && startIso !== '' && !announcedInTime(startIso);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await statusApi.create(maintenance
        ? { kind, title, message, startsAt: startIso, endsAt: endsAt ? new Date(endsAt).toISOString() : undefined }
        : { kind, impact, title, message });
      setTitle(''); setMessage(''); setStartsAt(''); setEndsAt('');
      onCreated();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding="md">
      <form onSubmit={submit} className="space-y-4">
        <h2 className="font-display text-[15px] font-extrabold text-text">Post a notice</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type" htmlFor="st-kind">
            <Select id="st-kind" value={kind} onChange={(e) => setKind(e.target.value as NoticeKind)}>
              <option value="INCIDENT">Incident: something is wrong now</option>
              <option value="MAINTENANCE">Planned maintenance</option>
            </Select>
          </Field>
          {maintenance ? <div /> : (
            <Field label="How bad" htmlFor="st-impact">
              <Select id="st-impact" value={impact} onChange={(e) => setImpact(e.target.value as NoticeImpact)}>
                <option value="DEGRADED">Degraded: some things slow or broken</option>
                <option value="OUTAGE">Outage: the platform can&apos;t be used</option>
              </Select>
            </Field>
          )}
          {maintenance && (
            <>
              <Field label="Starts" htmlFor="st-start">
                <Input id="st-start" type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
              </Field>
              <Field label="Ends" htmlFor="st-end">
                <Input id="st-end" type="datetime-local" required value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
              </Field>
            </>
          )}
        </div>
        {lateNotice && (
          <p className="rounded-cin border border-amber/30 bg-amber/10 px-3 py-2 text-[12.5px] font-semibold text-amber">
            This starts less than 48 hours from now, so under the service levels its downtime will count against uptime.
          </p>
        )}
        <Field label="Title" htmlFor="st-title" hint={maintenance ? 'e.g. "Database upgrade"' : 'e.g. "Videos are not loading"'}>
          <Input id="st-title" required maxLength={STATUS_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="What people should know" htmlFor="st-message"
          hint={maintenance ? 'What will be unavailable and for how long.' : 'What is affected and that you are working on it.'}>
          <Textarea id="st-message" required rows={3} maxLength={STATUS_LIMITS.message} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-sm font-semibold text-rose">{error}</p>}
        <Button type="submit" loading={saving}>{maintenance ? 'Schedule maintenance' : 'Post incident'}</Button>
      </form>
    </Card>
  );
}

function NoticeRow({ notice, onChanged }: { notice: StatusNotice; onChanged: () => void }) {
  const [message, setMessage] = useState('');
  const [resolve, setResolve] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = noticeLabel(notice);
  const maintenance = notice.kind === 'MAINTENANCE';

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await statusApi.addUpdate(notice.id, message, resolve);
      setMessage(''); setResolve(false);
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${notice.title}"? It disappears from the status page and its history.`)) return;
    setBusy(true);
    try {
      await statusApi.remove(notice.id);
      onChanged();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={label.tone}>{label.text}</Badge>
        {notice.endedAt && <Badge tone="neutral">{maintenance ? 'Completed' : 'Resolved'}</Badge>}
        {maintenance && <Badge tone={notice.excludedFromSla ? 'teal' : 'amber'}>{notice.excludedFromSla ? 'Announced in time' : 'Short notice'}</Badge>}
        <h3 className="min-w-0 flex-1 text-[14px] font-extrabold text-text">{notice.title}</h3>
        <button onClick={remove} disabled={busy} aria-label={`Delete ${notice.title}`} className="text-text3 hover:text-rose">
          <Trash2 size={16} />
        </button>
      </div>
      <p className="text-xs font-semibold text-text3">
        {formatDateTime(notice.startsAt)}
        {notice.endsAt && ` – ${formatDateTime(notice.endsAt)}${notice.endedAt ? '' : ' (planned)'}`}
        {notice.endedAt && ` · closed ${formatDateTime(notice.endedAt)}`}
      </p>
      <p className="whitespace-pre-line text-[13px] font-medium text-text2">{notice.message}</p>
      {notice.updates.length > 0 && (
        <ol className="space-y-1 border-l border-border pl-3 text-[12.5px] font-medium text-text2">
          {notice.updates.map((u) => (
            <li key={u.createdAt + u.message}><span className="font-bold text-text3">{formatDateTime(u.createdAt)}</span> — {u.message}</li>
          ))}
        </ol>
      )}
      {!notice.endedAt && (
        <form onSubmit={post} className="space-y-2 border-t border-border pt-3">
          <Textarea aria-label={`Update for ${notice.title}`} required rows={2} maxLength={STATUS_LIMITS.message}
            placeholder={maintenance ? 'e.g. "Finished early, everything is back."' : 'e.g. "We found the cause and are fixing it."'}
            value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[12.5px] font-semibold text-text2">
              <input type="checkbox" checked={resolve} onChange={(e) => setResolve(e.target.checked)} />
              {maintenance ? 'This completes the maintenance' : 'This resolves the incident'}
            </label>
            <Button type="submit" size="sm" loading={busy}>Post update</Button>
          </div>
          {error && <p role="alert" className="text-sm font-semibold text-rose">{error}</p>}
        </form>
      )}
    </Card>
  );
}
