import { getToken } from 'next-auth/jwt';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Backend-for-Frontend proxy. Every frontend service call goes to
 * `/api/backend/<path>` (same-origin, so the NextAuth session cookie rides
 * along). This handler runs on the server, reads the backend JWT out of the
 * encrypted NextAuth token, and forwards the request to the Spring Boot API
 * with an `Authorization: Bearer` header. The backend JWT never reaches the
 * browser.
 */
const BACKEND_URL =
  process.env.BACKEND_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8081';

async function handler(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  const segments = (await ctx.params).path ?? [];
  const target = `${BACKEND_URL}/${segments.join('/')}${req.nextUrl.search}`;

  const headers: Record<string, string> = {};
  const contentType = req.headers.get('content-type');
  if (contentType) headers['content-type'] = contentType;
  // Forward Range so the video streaming proxy supports seeking.
  const range = req.headers.get('range');
  if (range) headers['range'] = range;
  // Let the backend rate-limit by the real client, not by this proxy.
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) headers['x-forwarded-for'] = forwardedFor;
  // The browser's User-Agent (this proxy's own is meaningless): the HR activity log shows the device.
  const userAgent = req.headers.get('user-agent');
  if (userAgent) headers['x-client-user-agent'] = userAgent;
  const accessToken = token?.accessToken;
  if (accessToken) headers['authorization'] = `Bearer ${accessToken}`;

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';

  let res: Response;
  try {
    // Stream the request body through untouched so binary uploads (multipart
    // video) aren't corrupted. `duplex: 'half'` is required to send a stream.
    const init: RequestInit & { duplex?: 'half' } = { method: req.method, headers, cache: 'no-store' };
    if (hasBody) {
      init.body = req.body;
      init.duplex = 'half';
    }
    res = await fetch(target, init);
  } catch {
    return new Response(
      JSON.stringify({ message: 'Upstream backend is unreachable' }),
      { status: 502, headers: { 'content-type': 'application/json' } },
    );
  }

  // Stream the body through untouched (binary-safe) and preserve the headers
  // that matter for media + range requests. Never buffer as text — that would
  // corrupt video segments.
  const passHeaders = new Headers();
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'etag', 'last-modified', 'x-session-revoked', 'content-disposition']) {
    const v = res.headers.get(h);
    if (v) passHeaders.set(h, v);
  }
  if (!passHeaders.has('content-type')) passHeaders.set('content-type', 'application/json');

  // JSON and text (rosters, analytics) compress ~10x. fetch() above already decompressed
  // the backend's gzip, so compress again for browsers that accept it. Media streams and
  // range responses pass through untouched.
  const type = passHeaders.get('content-type') ?? '';
  const compressible = /json|text\/|csv/.test(type) && !passHeaders.has('content-range');
  if (compressible && res.body && (req.headers.get('accept-encoding') ?? '').includes('gzip')) {
    passHeaders.delete('content-length');
    passHeaders.set('content-encoding', 'gzip');
    passHeaders.append('vary', 'Accept-Encoding');
    return new Response(res.body.pipeThrough(new CompressionStream('gzip')), { status: res.status, headers: passHeaders });
  }
  return new Response(res.body, { status: res.status, headers: passHeaders });
}

export {
  handler as GET,
  handler as POST,
  handler as PUT,
  handler as PATCH,
  handler as DELETE,
};
