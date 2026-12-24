/**
 * What a seat package adds, worked out from its seat number so the words can never
 * disagree with it (S3: "+100" used to say "Room for 25 more employees").
 */
export function packageSeatsLine(seats: number): string {
  return `Room for ${seats.toLocaleString('en-US')} more employee${seats === 1 ? '' : 's'}.`;
}

/** An old stored description that only restated the seats ("Room for 25 more employees."). */
const SEATS_ONLY = /^\s*room for [\d,]+ more employees?\.?\s*$/i;

/** The admin's own note on a package, without a stale restatement of its seats. */
export function packageNote(description?: string | null): string | null {
  const d = description?.trim();
  return d && !SEATS_ONLY.test(d) ? d : null;
}
