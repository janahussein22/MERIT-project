export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const bad = (m) => new HttpError(400, m);
export const forbidden = (m = 'You are not allowed to do this') => new HttpError(403, m);
export const notFound = (m = 'Not found') => new HttpError(404, m);
export const conflict = (m) => new HttpError(409, m);

export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    const i = r.error.issues[0];
    const f = i.path.join('.');
    throw new HttpError(400, f ? `${f}: ${i.message}` : i.message);
  }
  return r.data;
}

export function toId(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw notFound();
  return n;
}

export const unjson = (s, d = []) => { try { return JSON.parse(s); } catch { return d; } };
