'use client';

import { useCallback, useEffect, useState } from 'react';

import { seatApi, SEATS_EVENT, type MySeats } from '@/lib/services';
import { SeatRequestModal, SeatUsageCard } from './EmployeeSeats';

/**
 * HR dashboard: the same seat-usage card as the Employees page (used, left, request more).
 * Starts from the server-rendered figures and refreshes when seats change.
 */
export function DashboardSeats({ initial }: { initial: MySeats }) {
  const [seats, setSeats] = useState(initial);
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => { seatApi.mine().then(setSeats).catch(() => {}); }, []);

  useEffect(() => {
    window.addEventListener(SEATS_EVENT, load);
    return () => window.removeEventListener(SEATS_EVENT, load);
  }, [load]);

  return (
    <>
      <SeatUsageCard seats={seats} onRequest={() => { setNotice(null); setModalOpen(true); }} onChanged={load} />
      {notice && (
        <p role="status" className="rounded-cin border border-teal/30 bg-teal/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-teal">
          {notice}
        </p>
      )}
      {modalOpen && (
        <SeatRequestModal seats={seats} onClose={() => setModalOpen(false)} onSent={(r) => {
          setModalOpen(false);
          load();
          setNotice(`Request for the ${r.packageName} package (+${r.seats} employees) sent. The admins have been emailed.`);
        }} />
      )}
    </>
  );
}
