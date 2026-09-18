'use client';

import { useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';

import { Button, Card, Field, Input, PageHeader } from '@/components/ui';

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
    </div>
  );
}
