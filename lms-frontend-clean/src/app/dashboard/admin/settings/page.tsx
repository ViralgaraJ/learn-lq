'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, MonitorSmartphone, Save } from 'lucide-react';

import { Button, Card, Field, Input, PageHeader } from '@/components/ui';
import { settingsApi } from '@/lib/services/devices';

/**
 * Global drip-schedule defaults — applied to new courses unless
 * overridden per-course. UI-only for now; persistence lands with the backend.
 */
export default function AdminSettingsPage() {
  const [videosPerRelease, setVideosPerRelease] = useState(2);
  const [releaseIntervalDays, setReleaseIntervalDays] = useState(7);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');

  const handleSave = async () => {
    setStatus('saving');
    await new Promise((r) => setTimeout(r, 700));
    setStatus('saved');
    setTimeout(() => setStatus('idle'), 2000);
  };

  return (
    <div className="max-w-3xl space-y-5 py-1">
      <PageHeader
        title="Settings"
        subtitle="Release cadence for new courses. Per-employee start dates are set by HR."
        actions={
          <>
            {status === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-teal">
                <CheckCircle2 size={14} /> Saved
              </span>
            )}
            <Button onClick={handleSave} loading={status === 'saving'} disabled={status === 'saving'}>
              {status !== 'saving' && <Save size={14} />}
              Save settings
            </Button>
          </>
        }
      />

      <Card padding="lg" className="space-y-5">
        <h2 className="font-display text-base font-extrabold text-text">Default release cadence</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Videos per release" hint="How many lessons unlock at once">
            <Input type="number" min={1} max={10} value={videosPerRelease}
              onChange={(e) => setVideosPerRelease(parseInt(e.target.value, 10) || 1)} />
          </Field>
          <Field label="Release interval (days)" hint="Time between releases">
            <Input type="number" min={1} max={60} value={releaseIntervalDays}
              onChange={(e) => setReleaseIntervalDays(parseInt(e.target.value, 10) || 1)} />
          </Field>
        </div>
        <div className="rounded-cin border border-border bg-cyan-dimmer p-4 text-[12.5px] font-semibold leading-relaxed text-text2">
          New courses release{' '}
          <strong className="text-cyan">{videosPerRelease} lesson{videosPerRelease !== 1 ? 's' : ''}</strong>
          {' every '}
          <strong className="text-cyan">{releaseIntervalDays} day{releaseIntervalDays !== 1 ? 's' : ''}</strong>.
          The deadline of each batch equals the unlock date of the next batch. Each employee&apos;s{' '}
          <strong className="text-cyan">start date</strong> is set by HR on their profile.
        </div>
      </Card>

      <SessionLimitsCard />
    </div>
  );
}

function SessionLimitsCard() {
  const [maxDevices, setMaxDevices] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'saving' | 'saved' | 'error'>('loading');

  useEffect(() => {
    settingsApi.get()
      .then((s) => { setMaxDevices(s.maxDevicesPerUser); setStatus('idle'); })
      .catch(() => setStatus('error'));
  }, []);

  const handleSave = async () => {
    if (maxDevices === null) return;
    setStatus('saving');
    try {
      const s = await settingsApi.update(maxDevices);
      setMaxDevices(s.maxDevicesPerUser);
      setStatus('saved');
      setTimeout(() => setStatus('idle'), 2000);
    } catch {
      setStatus('error');
    }
  };

  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-text">
          <MonitorSmartphone size={17} className="text-violet" /> Session limits
        </h2>
        {status === 'saved' && (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-teal">
            <CheckCircle2 size={14} /> Saved
          </span>
        )}
      </div>

      {status === 'error' && maxDevices === null ? (
        <p className="text-[13px] font-semibold text-rose">Could not load session settings.</p>
      ) : (
        <>
          <div className="max-w-xs">
            <Field label="Max signed-in devices per user" hint="Applies to every user across every company">
              <Input
                type="number"
                min={1}
                max={20}
                value={maxDevices ?? ''}
                disabled={maxDevices === null}
                onChange={(e) => setMaxDevices(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
            </Field>
          </div>
          <p className="rounded-cin border border-border bg-cyan-dimmer p-4 text-[12.5px] font-semibold leading-relaxed text-text2">
            A user signed in on {maxDevices ?? '—'} device{maxDevices === 1 ? '' : 's'} already will be blocked from
            signing in on another until they (or an admin) sign one out. When blocked, they can request that a
            specific device be signed out — approve or reject those under{' '}
            <strong className="text-cyan">Device Requests</strong>.
          </p>
          <Button onClick={handleSave} loading={status === 'saving'} disabled={status === 'saving' || maxDevices === null}>
            {status !== 'saving' && <Save size={14} />}
            Save session limit
          </Button>
        </>
      )}
    </Card>
  );
}
