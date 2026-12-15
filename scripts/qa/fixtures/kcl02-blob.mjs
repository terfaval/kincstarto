export const objects = new Map();
export const calls = [];
export let failPut = false;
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
  return { blobs: [...objects.keys()].filter(pathname => pathname.startsWith(options.prefix)).map(pathname => ({ pathname })), hasMore: false, cursor: null };
}
