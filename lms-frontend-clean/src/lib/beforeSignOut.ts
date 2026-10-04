import { signOut, type SignOutParams } from 'next-auth/react';

/**
 * Work that has to reach the backend while the sign-in is still valid, e.g. the video
 * player saving where the learner stopped. Signing out revokes the token, so anything
 * sent after it (even on pagehide) is refused.
 */
type Task = () => Promise<unknown>;

const tasks = new Set<Task>();

/** Run `task` before every sign-out from the app. Returns the unregister function. */
export function beforeSignOut(task: Task): () => void {
  tasks.add(task);
  return () => { tasks.delete(task); };
}

/** Most a sign-out waits for those tasks: a slow network mustn't hold the user on the page. */
const MAX_WAIT_MS = 1500;

/** Runs the registered tasks (bounded by MAX_WAIT_MS), then signs out. */
export async function signOutUser(params?: SignOutParams<true>) {
  const pending = Promise.allSettled(Array.from(tasks, (t) => t()));
  await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS))]);
  return signOut(params);
}
