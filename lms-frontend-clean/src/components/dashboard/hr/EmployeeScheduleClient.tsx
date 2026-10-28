'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, Save } from 'lucide-react';

import { Button, Card, Field, Input } from '@/components/ui';
import { ApiError, scheduleApi } from '@/lib/services';

interface EmployeeScheduleClientProps {
  employeeId: string;
  /** Fallback shown when HR hasn't set a date yet (the employee's joinedAt). */
  joinedAt: string;
  /** Called after a successful save, so the page can re-derive progress on the new schedule. */
  onSaved?: () => void;
}

/**
 * HR control: set the employee's program start date. The first series starts on this
 * date; each later one opens when the employee finishes the series before it. Persists
 * via scheduleApi.
 */
export function EmployeeScheduleClient({ employeeId, joinedAt, onSaved }: EmployeeScheduleClientProps) {
  const [date, setDate] = useState(joinedAt.slice(0, 10));
  const [hasOverride, setHasOverride] = useState(false);
  const [saved, setSaved] = useState(joinedAt.slice(0, 10));
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    scheduleApi.getForEmployee(employeeId).then((s) => {
      if (active && s) {
        setDate(s.programStartDate.slice(0, 10));
        setSaved(s.programStartDate.slice(0, 10));
        setHasOverride(s.hrSet ?? true);
      }
    });
    return () => {
      active = false;
    };
  }, [employeeId]);

  const handleSave = async () => {
    if (!date) return setError('Pick a start date.');
    setStatus('saving');
    setError(null);
    try {
      await scheduleApi.setStartDate(employeeId, date);
      setHasOverride(true);
      setSaved(date);
      setStatus('saved');
      onSaved?.();
      setTimeout(() => setStatus('idle'), 2000);
    } catch (e) {
      setStatus('idle');
      setError(e instanceof ApiError ? e.message : 'Couldn’t save the start date. Try again.');
    }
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
            {hasOverride ? 'HR-set start date.' : 'Not set — defaulting to join date.'} The first series starts on this date; each later series opens when the one before it is finished.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Program start date" className="sm:w-56">
          <Input type="date" value={date} onChange={(e) => { setDate(e.target.value); setError(null); }} />
        </Field>
        <div className="flex items-center gap-2.5 pb-0.5">
          <Button onClick={handleSave} loading={status === 'saving'} disabled={status === 'saving' || date === saved}>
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
      {error && (
        <p role="alert" className="flex items-center gap-2 text-[12.5px] font-semibold text-rose">
          <AlertCircle size={14} className="shrink-0" />{error}
        </p>
      )}
    </Card>
  );
}
