/**
 * Lets sign-out save where open lesson videos were stopped before the session ends.
 * Players register a flush (one last heartbeat); sign-out awaits them, briefly.
 */
type Flush = () => Promise<unknown>;

const flushers = new Set<Flush>();

/** Registers a flush; returns the function that unregisters it. */
export function onFlushWatchProgress(flush: Flush): () => void {
  flushers.add(flush);
  return () => { flushers.delete(flush); };
}

/** Runs every registered flush, giving up after `timeoutMs` so sign-out is never stuck. */
export async function flushWatchProgress(timeoutMs = 1500): Promise<void> {
  if (flushers.size === 0) return;
  await Promise.race([
    Promise.allSettled(Array.from(flushers, (f) => f())),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}
