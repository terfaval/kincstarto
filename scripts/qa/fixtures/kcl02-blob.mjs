import { createHash } from 'node:crypto';
export const objects = new Map();
export const calls = [];
export let failPut = false;
export let failDelete = false;
export let leaveAfterDelete = false;
export let mutateBeforeDelete = false;
export class BlobNotFoundError extends Error {}
export class BlobPreconditionFailedError extends Error {}
const digest = value => `"${createHash('sha256').update(value).digest('hex')}"`;
export async function head(pathname) {
  if (!objects.has(pathname)) throw new BlobNotFoundError('missing');
  const body = objects.get(pathname);
  return { pathname, size: Buffer.byteLength(body), etag: digest(body) };
}
export function setFailPut(value) { failPut = value; }
export function setDeleteBehavior({ fail = false, leave = false, mutate = false } = {}) {
  failDelete = fail; leaveAfterDelete = leave; mutateBeforeDelete = mutate;
}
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
  return body === undefined ? null : { statusCode: 200,
    blob: { pathname, etag: digest(body), size: Buffer.byteLength(body) }, stream: new Response(body).body };
}
export async function del(pathname, options) {
  calls.push(['del', pathname, options]);
  if (Array.isArray(pathname) || !options?.ifMatch) throw new Error('conditional single delete required');
  if (mutateBeforeDelete && objects.has(pathname)) objects.set(pathname, Buffer.concat([Buffer.from(objects.get(pathname)), Buffer.from(' ')]));
  if (!objects.has(pathname) || digest(objects.get(pathname)) !== options.ifMatch) throw new BlobPreconditionFailedError('etag mismatch');
  if (failDelete) throw new Error('uncertain delete');
  if (!leaveAfterDelete) objects.delete(pathname);
}
export async function list(options) {
  calls.push(['list', options.prefix, options]);
  const all = [...objects.keys()].filter(pathname => pathname.startsWith(options.prefix)).sort();
  const start = options.cursor ? Number(options.cursor) : 0;
  const selected = all.slice(start, start + options.limit);
  const hasMore = start + selected.length < all.length;
  return { blobs: selected.map(pathname => ({ pathname, size: Buffer.byteLength(objects.get(pathname)), etag: digest(objects.get(pathname)) })),
    hasMore, cursor: hasMore ? String(start + selected.length) : null };
}
