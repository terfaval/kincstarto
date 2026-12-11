/* Test-only process preload. Every Vercel Blob fetch is counted and blocked before network IO. */
const fs = require('node:fs');
const Module = require('node:module');
const target = process.env.KCL_BLOB_PROBE_FILE;
if (!target) throw new Error('KCL_BLOB_PROBE_FILE required');
let delegate = globalThis.fetch;
const local = host => host === 'localhost' || host === '127.0.0.1' || host === '::1';
const blob = (host, value) => host === 'blob.vercel-storage.com' || host.endsWith('.blob.vercel-storage.com') ||
  host === 'vercel.com' && String(value).includes('/api/blob');
const instrumented = function (...args) {
  const input = args[0];
  const value = typeof input === 'string' || input instanceof URL ? String(input) : input?.url;
  let host = '';
  try { host = new URL(value).hostname; } catch { /* non-URL input uses native validation */ }
  if (host) fs.appendFileSync(target, `fetch-host:${host}\n`);
  if (host && !local(host)) {
    fs.appendFileSync(target, blob(host, value) ? 'blob-call\n' : 'external-call\n');
    return Promise.reject(new Error('KCL fixture blocked external network IO'));
  }
  return delegate.apply(globalThis, args);
};
Object.defineProperty(globalThis, 'fetch', { configurable: true, enumerable: true,
  get: () => instrumented, set: value => { if (value !== instrumented) delegate = value; } });
const load = Module._load;
Module._load = function (request, parent, isMain) {
  const resolved = load.apply(this, arguments);
  if (request !== 'undici' || !resolved || typeof resolved.fetch !== 'function') return resolved;
  return new Proxy(resolved, { get(target, property, receiver) {
    if (property !== 'fetch') return Reflect.get(target, property, receiver);
    return function (...args) {
      const input = args[0];
      const value = typeof input === 'string' || input instanceof URL ? String(input) : input?.url;
      let parsed;
      try { parsed = new URL(value); } catch { return target.fetch(...args); }
      fs.appendFileSync(process.env.KCL_BLOB_PROBE_FILE, `undici-host:${parsed.hostname}\n`);
      if (!local(parsed.hostname)) {
        fs.appendFileSync(process.env.KCL_BLOB_PROBE_FILE,
          blob(parsed.hostname, parsed.href) ? 'blob-call\n' : 'external-call\n');
        return Promise.reject(new Error('KCL fixture blocked external network IO'));
      }
      return target.fetch(...args);
    };
  } });
};
fs.appendFileSync(target, 'probe-ready\n');
