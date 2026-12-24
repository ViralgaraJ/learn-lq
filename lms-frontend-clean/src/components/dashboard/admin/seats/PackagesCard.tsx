'use client';

import { useState } from 'react';
import { Package, Pencil, Plus, Trash2 } from 'lucide-react';

import { Badge, Button, Card, Field, Input, Modal, Switch, Textarea } from '@/components/ui';
import { ApiError, seatApi, type SeatPackage, type SeatPackageInput } from '@/lib/services';
import { packageNote, packageSeatsLine } from '@/lib/seatPackages';

/** Admin: the packages HR can ask for. */
export function PackagesCard({ packages, onChanged }: { packages: SeatPackage[]; onChanged: (message: string) => void }) {
  const [editing, setEditing] = useState<SeatPackage | 'new' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (p: SeatPackage) => {
    if (!window.confirm(`Delete the ${p.name} package? Companies keep seats they already have. To stop offering it but keep it, turn it off instead.`)) return;
    setBusy(p.id);
    setError(null);
    try {
      await seatApi.deletePackage(p.id);
      onChanged(`${p.name} was deleted.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not delete the package.');
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (p: SeatPackage, active: boolean) => {
    setBusy(p.id);
    setError(null);
    try {
      await seatApi.updatePackage(p.id, { ...p, priceLabel: p.priceLabel ?? undefined, description: p.description ?? undefined, active });
      onChanged(active ? `${p.name} is offered to HR again.` : `${p.name} is no longer offered to HR.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update the package.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 className="font-display text-[15px] font-extrabold text-text">Packages</h2>
          <p className="text-[12px] font-semibold text-text3">What HR can request. Prices are shown as written; payment happens outside the app.</p>
        </div>
        <Button size="sm" onClick={() => setEditing('new')}><Plus size={14} /> New package</Button>
      </div>
      {error && <p role="alert" className="border-b border-border px-5 py-3 text-[12.5px] font-bold text-rose">{error}</p>}
      {packages.length === 0 ? (
        <p className="px-5 py-10 text-center text-[13px] font-semibold text-text3">No packages yet. HR can&apos;t request seats until you add one.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {packages.map((p) => (
            <li key={p.id} className="flex flex-col rounded-cin-lg border border-border p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-cin bg-gold/10 text-gold"><Package size={16} /></span>
                {p.active ? <Badge tone="teal" dot>Offered</Badge> : <Badge tone="neutral">Off</Badge>}
              </div>
              <p className="mt-3 text-[14px] font-extrabold text-text">{p.name}</p>
              <p className="font-display text-[22px] font-extrabold text-gold">+{p.seats}</p>
              {p.priceLabel && <p className="text-[12.5px] font-bold text-text2">{p.priceLabel}</p>}
              <p className="mt-1 text-[12px] font-medium leading-snug text-text2">{packageSeatsLine(p.seats)}</p>
              {packageNote(p.description) && <p className="mt-1 text-[12px] font-medium leading-snug text-text3">{packageNote(p.description)}</p>}
              <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                <Switch checked={p.active} disabled={busy === p.id} onChange={(v) => toggle(p, v)} aria-label={`Offer ${p.name}`} />
                <span className="flex gap-1">
                  <button type="button" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)} className="rounded-md p-1.5 text-text3 hover:bg-cyan-dimmer hover:text-cyan"><Pencil size={14} /></button>
                  <button type="button" aria-label={`Delete ${p.name}`} disabled={busy === p.id} onClick={() => remove(p)} className="rounded-md p-1.5 text-rose/70 hover:bg-rose/10 hover:text-rose"><Trash2 size={14} /></button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <PackageModal
          initial={editing === 'new' ? null : editing}
          nextOrder={packages.length + 1}
          onClose={() => setEditing(null)}
          onSaved={(name, created) => { setEditing(null); onChanged(created ? `${name} was added.` : `${name} was saved.`); }}
        />
      )}
    </Card>
  );
}

function PackageModal({ initial, nextOrder, onClose, onSaved }: {
  initial: SeatPackage | null;
  nextOrder: number;
  onClose: () => void;
  onSaved: (name: string, created: boolean) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [seats, setSeats] = useState(String(initial?.seats ?? 50));
  const [price, setPrice] = useState(initial?.priceLabel ?? '');
  const [description, setDescription] = useState(packageNote(initial?.description) ?? '');
  const [active, setActive] = useState(initial?.active ?? true);
  const [order, setOrder] = useState(String(initial?.sortOrder ?? nextOrder));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const n = Number(seats);
    const o = Number(order);
    if (name.trim().length < 2) return setError('Give the package a name.');
    if (!Number.isInteger(n) || n < 1) return setError('Seats must be a whole number of at least 1.');
    if (!Number.isInteger(o) || o < 0) return setError('Order must be a whole number.');
    const input: SeatPackageInput = {
      name: name.trim(), seats: n, priceLabel: price.trim() || undefined, description: description.trim() || undefined,
      active, sortOrder: o,
    };
    setBusy(true);
    setError(null);
    try {
      if (initial) await seatApi.updatePackage(initial.id, input); else await seatApi.createPackage(input);
      onSaved(input.name, !initial);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the package.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={initial ? 'Edit package' : 'New package'} subtitle="HR sees this when they ask for more seats." onClose={onClose}>
      <div className="space-y-4 px-6 py-5">
        {error && <p role="alert" className="rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">{error}</p>}
        <Field label="Name"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Growth" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Extra employees"><Input type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} /></Field>
          <Field label="Order" hint="Lower shows first"><Input type="number" min={0} value={order} onChange={(e) => setOrder(e.target.value)} /></Field>
        </div>
        <Field label="Price (optional)" hint="Shown as written, e.g. LKR 25,000 / year">
          <Input value={price} maxLength={60} onChange={(e) => setPrice(e.target.value)} placeholder="LKR 25,000 / year" />
        </Field>
        <Field label="Note (optional)" hint={`“${packageSeatsLine(Number(seats) > 0 ? Number(seats) : 0)}” is shown automatically. Add anything else HR should know.`}>
          <Textarea rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <label className="flex items-center justify-between gap-3 text-[13px] font-semibold text-text2">
          Offer to HR
          <Switch checked={active} onChange={setActive} aria-label="Offer to HR" />
        </label>
        <div className="flex gap-2.5 pt-1">
          <Button type="button" variant="secondary" className="w-full" onClick={onClose}>Cancel</Button>
          <Button type="button" className="w-full" loading={busy} disabled={busy} onClick={save}>
            {initial ? 'Save package' : 'Add package'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
