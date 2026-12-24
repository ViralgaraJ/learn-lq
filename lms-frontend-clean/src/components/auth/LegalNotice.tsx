import Link from 'next/link';

/** One line under account set-up forms: what the person agrees to by continuing. */
export function LegalNotice() {
  return (
    <p className="text-center text-[12px] font-medium leading-relaxed text-text3">
      By continuing you agree to the <Link href="/terms" className="font-bold text-cyan hover:underline">terms of use</Link> and
      confirm you&apos;ve read the <Link href="/privacy" className="font-bold text-cyan hover:underline">privacy notice</Link>.
    </p>
  );
}
