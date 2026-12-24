'use client';

import { useEffect, useState } from 'react';
import { Building, Check, Gift, Trash2 } from 'lucide-react';

import { Badge, Button, Drawer, Input, Select, Textarea } from '@/components/ui';
import { seatTone } from '@/components/dashboard/hr/EmployeeSeats';
import { ApiError, seatApi, type CompanySeats, type SeatPackage, type SeatUsage } from '@/lib/services';
import { cn, formatDate } from '@/lib/utils';

/** Admin: one company's seats — its base limit, packages it has, and its requests. */
export function CompanySeatsDrawer({ company, packages, onClose, onChanged }: {
  company: SeatUsage;
  packages: SeatPackage[];
  onClose: () => void;
  onChanged: (usage: SeatUsage) => void;
}) {
  const [data, setData] = useState<CompanySeats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Base limit
  const [useDefault, setUseDefault] = useState(!company.customBase);
  const [base, setBase] = useState(String(company.baseLimit));

  // Give seats
  const [grantPkg, setGrantPkg] = useState(packages.find((p) => p.active)?.id ?? 'CUSTOM');
  const [customSeats, setCustomSeats] = useState('10');
  const [grantNote, setGrantNote] = useState('');

  useEffect(() => {
    seatApi.company(company.companyId).then(setData).catch(() => setError('Could not load this company.'));
  }, [company.companyId]);

  const usage = data?.usage ?? company;
  const tone = seatTone(usage.percent, usage.remaining);

  const run = async (key: string, task: () => Promise<CompanySeats>, message: string) => {
    setBusy(key);
    setError(null);
    setSaved(null);
    try {
      const next = await task();
      setData(next);
      onChanged(next.usage);
      setSaved(message);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const saveBase = () => {
    const n = Number(base);
    if (!useDefault && (!Number.isInteger(n) || n < 0)) { setError('Enter a whole number for the limit.'); return; }
    run('base', () => seatApi.setCompanyLimit(company.companyId, useDefault ? null : n),
      useDefault ? 'This company now uses the default limit.' : `Base limit set to ${n}.`);
  };

  const give = () => {
    const custom = grantPkg === 'CUSTOM';
    const n = Number(customSeats);
    if (custom && (!Number.isInteger(n) || n < 1)) { setError('Enter how many seats to give.'); return; }
    run('grant', () => seatApi.grant(company.companyId, custom
      ? { seats: n, note: grantNote.trim() || undefined }
      : { packageId: grantPkg, note: grantNote.trim() || undefined }),
    custom ? `${n} seats added.` : `${packages.find((p) => p.id === grantPkg)?.name ?? 'Package'} added.`)
      .then(() => setGrantNote(''));
  };

  const removeGrant = (id: string, name: string, seats: number) => {
    if (!window.confirm(`Remove ${name} (${seats} seats)? Employees already added stay, but HR can't add more until they're under the limit.`)) return;
    run(`remove-${id}`, () => seatApi.removeGrant(id), `${name} removed.`);
  };

  return (
    <Drawer
      open
      onClose={onClose}
      leading={<span className="flex h-12 w-12 items-center justify-center rounded-cin-lg border border-border2 bg-cyan-dimmer text-cyan"><Building size={20} /></span>}
      title={company.companyName}
      subtitle={`${usage.used} of ${usage.limit} seats used`}
      footer={<Button variant="secondary" className="w-full" onClick={onClose}>Close</Button>}
    >
      <div className="space-y-6">
        <section>
          <div className="mb-1.5 flex justify-between text-[12.5px] font-bold">
            <span className={tone.text}>{usage.used} used</span>
            <span className="text-text3">{usage.remaining} left of {usage.limit}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-border">
            <div className={cn('h-full rounded-full bg-gradient-to-r', tone.bar)} style={{ width: `${usage.percent}%` }} />
          </div>
          <p className="mt-1.5 text-[11.5px] font-semibold text-text3">
            {usage.baseLimit} base ({usage.customBase ? 'set for this company' : 'platform default'}) + {usage.extraSeats} from packages.
            Every employee uses a seat, deactivated ones too. Only deleting an employee frees it.
          </p>
        </section>

        {saved && <p role="status" className="rounded-cin border border-teal/30 bg-teal/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-teal">{saved}</p>}
        {error && <p role="alert" className="rounded-cin border border-rose/30 bg-rose/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose">{error}</p>}

        <section className="space-y-2.5">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-text2">Base limit</h3>
          <div className="flex flex-wrap gap-2">
            {[[true, 'Platform default'], [false, 'Custom']].map(([v, label]) => (
              <button key={String(v)} type="button" onClick={() => setUseDefault(v as boolean)} aria-pressed={useDefault === v}
                className={cn('rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-colors',
                  useDefault === v ? 'border-border2 bg-cyan-dim text-cyan' : 'border-border text-text3 hover:border-border2')}>
                {label as string}
              </button>
            ))}
          </div>
          {!useDefault && (
            <Input type="number" min={0} value={base} onChange={(e) => setBase(e.target.value)} aria-label="Base limit for this company" />
          )}
          <Button size="sm" loading={busy === 'base'} disabled={!!busy} onClick={saveBase}><Check size={13} /> Save base limit</Button>
        </section>

        <section className="space-y-2.5 rounded-cin-lg border border-gold/25 bg-gold/[0.05] p-4">
          <h3 className="flex items-center gap-2 text-[12px] font-extrabold uppercase tracking-wider text-text2"><Gift size={13} className="text-gold" /> Give seats</h3>
          <p className="text-[11.5px] font-medium text-text3">For a package bought outside a request, or a goodwill top-up.</p>
          <Select value={grantPkg} onChange={(e) => setGrantPkg(e.target.value)} aria-label="Package to give">
            {packages.filter((p) => p.active).map((p) => (
              <option key={p.id} value={p.id}>{p.name} (+{p.seats}){p.priceLabel ? ` · ${p.priceLabel}` : ''}</option>
            ))}
            <option value="CUSTOM">Custom number of seats</option>
          </Select>
          {grantPkg === 'CUSTOM' && (
            <Input type="number" min={1} value={customSeats} onChange={(e) => setCustomSeats(e.target.value)} aria-label="Seats to give" />
          )}
          <Textarea rows={2} maxLength={1000} value={grantNote} onChange={(e) => setGrantNote(e.target.value)} placeholder="Note (optional) — e.g. invoice number" aria-label="Note" />
          <Button size="sm" loading={busy === 'grant'} disabled={!!busy} onClick={give}><Gift size={13} /> Give seats</Button>
        </section>

        <section>
          <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Packages this company has</h3>
          {!data ? <p className="text-[12.5px] font-medium text-text3">Loading…</p>
            : data.grants.length === 0 ? <p className="rounded-cin border border-border px-3.5 py-2.5 text-[12.5px] font-medium text-text3">None yet.</p>
              : (
                <ul className="space-y-2">
                  {data.grants.map((g) => (
                    <li key={g.id} className="flex items-start gap-3 rounded-cin border border-border px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-bold text-text">{g.packageName} <span className="text-gold">+{g.seats}</span></p>
                        <p className="text-[11.5px] font-semibold text-text3">
                          {g.fromRequest ? 'Approved request' : 'Given'} by {g.grantedByName} · {formatDate(g.createdAt)}
                        </p>
                        {g.note && <p className="mt-0.5 text-[12px] font-medium italic text-text3">“{g.note}”</p>}
                      </div>
                      <button type="button" aria-label={`Remove ${g.packageName}`} disabled={!!busy}
                        onClick={() => removeGrant(g.id, g.packageName, g.seats)} className="text-rose/70 hover:text-rose disabled:opacity-40">
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
        </section>

        {data && data.requests.length > 0 && (
          <section>
            <h3 className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wider text-text2">Requests</h3>
            <ul className="space-y-1.5">
              {data.requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <Badge tone={r.status === 'PENDING' ? 'amber' : r.status === 'APPROVED' ? 'teal' : r.status === 'REJECTED' ? 'rose' : 'neutral'}>
                    {r.status === 'PENDING' ? 'Waiting' : r.status === 'APPROVED' ? 'Approved' : r.status === 'REJECTED' ? 'Declined' : 'Cancelled'}
                  </Badge>
                  <span className="font-bold text-text">{r.packageName} (+{r.seats})</span>
                  <span className="font-semibold text-text3">by {r.requestedByName} · {formatDate(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Drawer>
  );
}
