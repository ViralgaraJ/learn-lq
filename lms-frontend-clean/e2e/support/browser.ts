import type { Page } from '@playwright/test';

export interface BrowserResponse {
  status: number;
  text: string;
  headers: Record<string, string>;
  json: () => unknown;
}

/**
 * fetch('/api/backend' + path) from inside the page, exactly like running it in DevTools:
 * the same-origin proxy attaches the signed-in user's token.
 */
export async function browserFetch(
  page: Page,
  path: string,
  init: { method?: string; body?: unknown; rawBody?: string } = {},
): Promise<BrowserResponse> {
  const r = await page.evaluate(async ({ path, method, body, rawBody }) => {
    const res = await fetch(`/api/backend${path}`, {
      method: method ?? 'GET',
      headers: body !== undefined || rawBody !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k] = v; });
    return { status: res.status, text: await res.text(), headers };
  }, { path, method: init.method, body: init.body, rawBody: init.rawBody });
  return { ...r, json: () => JSON.parse(r.text) };
}
