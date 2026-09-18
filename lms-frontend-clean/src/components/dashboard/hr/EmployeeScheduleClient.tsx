'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Save } from 'lucide-react';

import { Button, Card, Field, Input } from '@/components/ui';
import { scheduleApi } from '@/lib/services';

interface EmployeeScheduleClientProps {
  employeeId: string;
  /** Fallback shown when HR hasn't set a date yet (the employee's joinedAt). */
  joinedAt: string;
}

/**
 * HR control: set the employee's program start date. All 7 courses then unlock
 * on the drip cascade from this date. Persists via scheduleApi.
 */
export function EmployeeScheduleClient({ employeeId, joinedAt }: EmployeeScheduleClientProps) {
  const [date, setDate] = useState(joinedAt.slice(0, 10));
  const [hasOverride, setHasOverride] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');

  useEffect(() => {
    let active = true;
    scheduleApi.getForEmployee(employeeId).then((s) => {
      if (active && s) {
        setDate(s.programStartDate.slice(0, 10));
        setHasOverride(true);
      }
    });
    return () => {
      active = false;
    };
  }, [employeeId]);

  const handleSave = async () => {
    setStatus('saving');
    await scheduleApi.setStartDate(employeeId, date);
    setHasOverride(true);
    setStatus('saved');
    setTimeout(() => setStatus('idle'), 2000);
  };

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-cin bg-cyan/10 text-cyan">
          <CalendarClock size={17} />
        </span>
        <div>
          <h2 className="font-display text-base font-extrabold text-text">Program schedule</h2>
          <p className="text-[12px] font-medium text-text3">
            {hasOverride ? 'HR-set start date.' : 'Not set — defaulting to join date.'} Lessons unlock on the drip cascade from this date.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Program start date" className="sm:w-56">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="flex items-center gap-2.5 pb-0.5">
          <Button onClick={handleSave} loading={status === 'saving'} disabled={status === 'saving'}>
            {status !== 'saving' && <Save size={14} />}
            Save schedule
          </Button>
          {status === 'saved' && (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-teal">
              <CheckCircle2 size={14} /> Saved
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
