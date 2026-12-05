// Only Hannah can start runs or hit the kill switch: requests must carry ORCH_ADMIN_KEY.
import { timingSafeEqual } from 'node:crypto';

export function authorized(req: Request): Response | null {
  const key = process.env.ORCH_ADMIN_KEY;
  if (!key) {
    if (process.env.VERCEL) return Response.json({ error: 'Set ORCH_ADMIN_KEY in the Vercel project settings first.' }, { status: 503 });
    return null; // local development
  }
  const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? new URL(req.url).searchParams.get('key') ?? '';
  const a = Buffer.from(given), b = Buffer.from(key);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  return null;
}
