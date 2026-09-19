'use client';

import { useEffect, useState } from 'react';
import { Check, MonitorSmartphone, X } from 'lucide-react';

import { Avatar, Badge, Button, Card, PageHeader } from '@/components/ui';
import { deviceAdminApi, type DeviceRemovalRequestView } from '@/lib/services/devices';

export function DeviceRequestsClient() {
  const [requests, setRequests] = useState<DeviceRemovalRequestView[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => deviceAdminApi.pending().then(setRequests).catch(() => setRequests([]));
  useEffect(() => { load(); }, []);

  const resolve = async (id: string, action: 'approve' | 'reject') => {
    setBusyId(id);
    try {
      await (action === 'approve' ? deviceAdminApi.approve(id) : deviceAdminApi.reject(id));
      setNotice(action === 'approve' ? 'Device signed out and request approved.' : 'Request rejected.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Device Requests"
        subtitle="Users who hit their device limit and asked to sign one out. Approving signs that device out immediately."
      />

      {notice && (
        <div className="flex items-center gap-3 rounded-cin-lg border border-teal/30 bg-teal/10 px-4 py-3 text-sm font-semibold text-teal">
          <p className="flex-1">{notice}</p>
          <button onClick={() => setNotice(null)} className="text-teal/70 hover:text-teal" aria-label="Dismiss">✕</button>
        </div>
      )}

      <Card padding="none">
        {requests === null ? (
          <p className="px-5 py-6 text-center text-sm font-semibold text-text2">Loading…</p>
        ) : requests.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
            <MonitorSmartphone size={28} className="text-text3" />
            <p className="text-sm font-semibold text-text2">No pending device requests.</p>
          </div>
        ) : (
          <ul>
            {requests.map((r, idx) => (
              <li key={r.id} className={idx < requests.length - 1 ? 'border-b border-border' : ''}>
                <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <Avatar name={r.userFullName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-text">{r.userFullName}</div>
                      <div className="text-[11.5px] font-semibold text-text3">
                        {r.userEmail}{r.companyName ? ` · ${r.companyName}` : ''}
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Badge tone="amber">wants to sign out</Badge>
                        <span className="text-[12.5px] font-bold text-text2">{r.device.label}</span>
                      </div>
                      {r.note && <p className="mt-1 text-[12px] font-medium italic text-text3">&ldquo;{r.note}&rdquo;</p>}
                      <div className="mt-1 text-[11px] font-semibold text-text3">
                        {r.device.ip ? `${r.device.ip} · ` : ''}Last active {new Date(r.device.lastActiveAt).toLocaleString()}
                        {' · requested '}{new Date(r.createdAt).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 sm:flex-shrink-0">
                    <Button
                      variant="secondary"
                      loading={busyId === r.id}
                      disabled={busyId !== null}
                      onClick={() => resolve(r.id, 'reject')}
                    >
                      <X size={14} /> Reject
                    </Button>
                    <Button
                      loading={busyId === r.id}
                      disabled={busyId !== null}
                      onClick={() => resolve(r.id, 'approve')}
                    >
                      <Check size={14} /> Approve
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
