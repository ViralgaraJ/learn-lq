'use client';

import { useState } from 'react';
import { Building2, Check, CheckCircle2, Inbox, X } from 'lucide-react';

import { Avatar, Badge, Button, Card, PageHeader } from '@/components/ui';
import { accessRequestApi, type AccessRequest } from '@/lib/services/accessRequests';
import { cn } from '@/lib/utils';

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins || 1}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString();
}

interface Props {
  initial: AccessRequest[];
  /** Admin spans companies, so each row shows which company the person is joining. */
  showCompany?: boolean;
}

export function AccessRequestsClient({ initial, showCompany = false }: Props) {
  const [requests, setRequests] = useState<AccessRequest[]>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const decide = async (r: AccessRequest, action: 'approve' | 'reject') => {
    if (action === 'reject' && !window.confirm(`Reject ${r.fullName}'s request? Their account will be deactivated.`)) return;
    setBusy(r.id);
    setNotice(null);
    try {
      await (action === 'approve' ? accessRequestApi.approve(r.id) : accessRequestApi.reject(r.id));
      setRequests((prev) => prev.filter((x) => x.id !== r.id));
      setNotice({
        ok: true,
        text: action === 'approve'
          ? `${r.fullName} approved. A set-password email was sent to ${r.email}.`
          : `${r.fullName}'s request was rejected.`,
      });
    } catch (e) {
      const text = e instanceof Error ? e.message : 'Something went wrong';
      // Someone else may have handled it already: refresh the list so it disappears.
      if (/already been handled/i.test(text)) setRequests((prev) => prev.filter((x) => x.id !== r.id));
      setNotice({ ok: false, text });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Access requests"
        subtitle="People who asked to join with their work email. Approve to email them a link to set their password."
        actions={requests.length > 0 ? <Badge tone="amber">{requests.length} pending</Badge> : undefined}
      />

      {notice && (
        <div
          role="status"
          className={cn(
            'flex items-center gap-2 rounded-cin border px-4 py-3 text-[13px] font-semibold',
            notice.ok ? 'border-teal/30 bg-teal/[0.06] text-teal' : 'border-rose/30 bg-rose/[0.06] text-rose',
          )}
        >
          {notice.ok && <CheckCircle2 size={15} />}
          {notice.text}
        </div>
      )}

      <Card padding="none">
        {requests.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3">
              <Inbox size={22} />
            </span>
            <p className="font-display text-[15px] font-extrabold text-text">No pending requests</p>
            <p className="text-[12.5px] font-medium text-text3">New sign-up requests will appear here.</p>
          </div>
        ) : (
          <ul>
            {requests.map((r, i) => (
              <li
                key={r.id}
                className={cn('flex flex-wrap items-center gap-4 px-5 py-4', i < requests.length - 1 && 'border-b border-border')}
              >
                <Avatar name={r.fullName} size="md" tone="amber" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-bold text-text">{r.fullName}</div>
                  <div className="truncate text-[12px] font-semibold text-text3">{r.email}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] font-semibold text-text3">
                    {showCompany && r.companyName && (
                      <span className="inline-flex items-center gap-1"><Building2 size={12} />{r.companyName}</span>
                    )}
                    {r.department && <Badge tone="neutral">{r.department}</Badge>}
                    <span>Requested {ago(r.createdAt)}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="danger" disabled={busy === r.id} onClick={() => decide(r, 'reject')}>
                    <X size={14} /> Reject
                  </Button>
                  <Button size="sm" loading={busy === r.id} disabled={busy !== null && busy !== r.id} onClick={() => decide(r, 'approve')}>
                    <Check size={14} /> Approve
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
