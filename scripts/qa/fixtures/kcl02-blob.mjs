export const objects = new Map();
export const calls = [];
export let failPut = false;
export class BlobNotFoundError extends Error {}
export class BlobPreconditionFailedError extends Error {}
export async function head(pathname) {
  if (!objects.has(pathname)) throw new BlobNotFoundError('missing');
  const body = objects.get(pathname);
  return { pathname, size: Buffer.byteLength(body), etag: 'fixture' };
}
export function setFailPut(value) { failPut = value; }
export async function put(pathname, body, options) {
  calls.push(['put', pathname, options]);
  if (failPut) throw new Error('uncertain');
  if (objects.has(pathname) || options.access !== 'private' || options.allowOverwrite !== false) throw new Error('invalid put');
  objects.set(pathname, body);
  return { pathname };
}
export async function get(pathname, options) {
  calls.push(['get', pathname, options]);
  const body = objects.get(pathname);
  return body === undefined ? null : { statusCode: 200, blob: { pathname }, stream: new Response(body).body };
}
export async function list(options) {
  calls.push(['list', options.prefix, options]);
  const all = [...objects.keys()].filter(pathname => pathname.startsWith(options.prefix)).sort();
  const start = options.cursor ? Number(options.cursor) : 0;
  const selected = all.slice(start, start + options.limit);
  const hasMore = start + selected.length < all.length;
  return { blobs: selected.map(pathname => ({ pathname })), hasMore, cursor: hasMore ? String(start + selected.length) : null };
}
