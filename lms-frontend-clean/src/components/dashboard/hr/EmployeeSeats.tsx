'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Package, Send, Users, X } from 'lucide-react';

import { Badge, Button, Card, Modal, Textarea } from '@/components/ui';
import { ApiError, refreshSeats, seatApi, type MySeats, type SeatRequest } from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';
import { packageNote, packageSeatsLine } from '@/lib/seatPackages';

/** Bar colour: fine, getting close (90%+), full. */
export function seatTone(percent: number, remaining: number) {
  if (remaining === 0) return { bar: 'from-rose to-rose/70', text: 'text-rose' };
  if (percent >= 90) return { bar: 'from-amber to-amber/70', text: 'text-amber' };
  return { bar: 'from-cyan to-violet', text: 'text-cyan' };
}

/**
 * HR: how many of the company's employee seats are used, and the way to ask for more.
 * Every employee uses a seat, including deactivated ones; only deleting one frees it.
 */
export function SeatUsageCard({ seats, onRequest, onChanged }: {
  seats: MySeats;
  onRequest: () => void;
  onChanged: () => void;
}) {
  const { usage } = seats;
  const pending = seats.requests.find((r) => r.status === 'PENDING');
  const lastDecided = seats.requests.find((r) => r.status === 'APPROVED' || r.status === 'REJECTED');
  const tone = seatTone(usage.percent, usage.remaining);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancel = async (r: SeatRequest) => {
    if (!window.confirm(`Cancel your request for the ${r.packageName} package?`)) return;
    setBusy(true);
    setError(null);
    try {
      await seatApi.cancel(r.id);
      refreshSeats();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not cancel the request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card padding="md" className="space-y-3" aria-label="Employee seats">
      {/* Phones: the button drops under the numbers, full width. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-cyan">
            <Users size={18} />
          </span>
          <div className="min-w-0">
            <p className="whitespace-nowrap text-[11px] font-extrabold uppercase tracking-wider text-text3">Employee seats</p>
            <p className="font-display text-[17px] font-extrabold text-text">
              <span className="whitespace-nowrap"><span className={tone.text}>{usage.used}</span> of {usage.limit} used</span>
              <span className="ml-2 whitespace-nowrap text-[12.5px] font-bold text-text3">
                {usage.remaining === 0 ? 'No seats left' : `${usage.remaining} left`}
              </span>
            </p>
          </div>
        </div>
        {pending ? (
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <Badge tone="amber" dot className="min-w-0"><Clock size={11} className="shrink-0" /> <span className="truncate">{pending.packageName} (+{pending.seats}) requested</span></Badge>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => cancel(pending)}>Cancel</Button>
          </div>
        ) : (
          <Button size="sm" variant={usage.percent >= 90 ? 'primary' : 'secondary'} onClick={onRequest} className="w-full sm:w-auto">
            <Package size={14} /> Request more seats
          </Button>
        )}
      </div>

      <div className="h-2.5 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuemin={0}
        aria-valuemax={usage.limit} aria-valuenow={usage.used} aria-label="Seats used">
        <div className={cn('h-full rounded-full bg-gradient-to-r transition-all', tone.bar)} style={{ width: `${usage.percent}%` }} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-semibold text-text3">
        <span>
          {usage.baseLimit} included{usage.extraSeats > 0 ? ` + ${usage.extraSeats} from packages` : ''} · every employee uses a seat, deactivated ones too
        </span>
        {lastDecided && !pending && lastDecided.decidedAt && (
          <span className={lastDecided.status === 'APPROVED' ? 'text-teal' : 'text-rose'}>
            {lastDecided.status === 'APPROVED' ? 'Approved' : 'Declined'}: {lastDecided.packageName} · {formatDate(lastDecided.decidedAt)}
          </span>
        )}
      </div>

      {usage.remaining === 0 && !pending && (
        <p className="flex items-start gap-2 rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          You can&apos;t add, import or approve employees until you have more seats.
          Request a package.
        </p>
      )}
      {error && <p role="alert" className="text-[12.5px] font-bold text-rose">{error}</p>}
    </Card>
  );
}

/** HR picks a package and sends the request to the admins. */
export function SeatRequestModal({ seats, onClose, onSent }: {
  seats: MySeats;
  onClose: () => void;
  onSent: (r: SeatRequest) => void;
}) {
  const [packageId, setPackageId] = useState<string | null>(seats.packages[0]?.id ?? null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = seats.packages.find((p) => p.id === packageId);

  const send = async () => {
    if (!packageId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await seatApi.request(packageId, note.trim() || undefined);
      refreshSeats();
      onSent(r);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the request. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Request more seats"
      subtitle={<>You&apos;re using {seats.usage.used} of {seats.usage.limit}. Pick a package and an admin will confirm it.</>}
      onClose={onClose}
      className="max-w-[560px]"
    >
      <div className="space-y-4 px-4 pt-4 sm:px-6 sm:pt-5">
        {seats.packages.length === 0 ? (
          <p className="rounded-cin border border-border bg-cyan-dimmer px-4 py-3 text-[13px] font-semibold text-text2">
            No packages are offered right now. Please contact your Spaize Trans administrator.
          </p>
        ) : (
          <div role="radiogroup" aria-label="Package" className="grid grid-cols-2 gap-2 sm:gap-2.5">
            {seats.packages.map((p) => {
              const on = p.id === packageId;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPackageId(p.id)}
                  className={cn(
                    'relative rounded-cin-lg border px-3 py-2.5 text-left transition-all sm:px-4 sm:py-3',
                    on ? 'border-gold/50 bg-gold/[0.08] shadow-[0_0_18px_rgba(224,165,59,0.15)]' : 'border-border hover:border-border2',
                  )}
                >
                  {on && <CheckCircle2 size={15} className="absolute right-2.5 top-2.5 text-gold" />}
                  <p className="pr-5 text-[13px] font-extrabold leading-tight text-text sm:text-[13.5px]">{p.name}</p>
                  <p className="mt-0.5 font-display text-[18px] font-extrabold text-gold sm:text-[20px]">
                    +{p.seats} <span className="text-[11.5px] font-semibold text-text3">employees</span>
                  </p>
                  {p.priceLabel && <p className="mt-1 text-[12px] font-bold text-text2 sm:text-[12.5px]">{p.priceLabel}</p>}
                  <p className="mt-1 hidden text-[11.5px] font-medium leading-snug text-text3 sm:block">
                    {packageSeatsLine(p.seats)}{packageNote(p.description) ? ` ${packageNote(p.description)}` : ''}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {picked && (
          <p className="text-[12.5px] font-semibold text-text2">
            Your limit would go from {seats.usage.limit} to <span className="text-gold">{seats.usage.limit + picked.seats}</span> employees.
          </p>
        )}

        <div>
          <label htmlFor="seat-note" className="mb-1.5 block text-[12px] font-extrabold uppercase tracking-wider text-text2">
            Note for the admin <span className="font-bold normal-case tracking-normal text-text3">(optional)</span>
          </label>
          <Textarea id="seat-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="E.g. a purchase order number, or when you need the seats." />
        </div>

        <p className="text-[11.5px] font-medium text-text3">
          The admins are emailed. You&apos;ll get an email when they approve or decline it. Payment is arranged with your
          Spaize Trans contact.
        </p>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose">
            <X size={14} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}

      </div>
      {/* Stays at the bottom of the dialog while the packages scroll. */}
      <div className="sticky bottom-0 flex gap-2.5 border-t border-border bg-[#0C1221] px-4 py-3 sm:px-6 sm:py-4">
        <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
        <Button type="button" className="w-full" loading={busy} disabled={busy || !packageId} onClick={send}>
          {!busy && <Send size={14} />} Send request
        </Button>
      </div>
    </Modal>
  );
}
