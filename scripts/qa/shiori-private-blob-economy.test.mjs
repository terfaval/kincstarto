import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
const mock = `export async function get(...args) { return globalThis.shioriMock.get(...args); }
export async function head(...args) { return globalThis.shioriMock.head(...args); }
export async function put(...args) { return globalThis.shioriMock.put(...args); }`;
const mockUrl = 'data:text/javascript,' + encodeURIComponent(mock);
const loader = `export async function resolve(s,c,n) {
 if(s==='@vercel/blob') return {url:${JSON.stringify(mockUrl)},shortCircuit:true};
 if(s.startsWith('.') && !/\\.[a-z]+$/.test(s)) return n(s+'.ts',c);
 return n(s,c);
}`;
register('data:text/javascript,' + encodeURIComponent(loader), import.meta.url);
const { readShioriPrivateState, readShioriPrivateBlob, updateShioriPrivateBlob, SHIORI_PRIVATE_PATH: path } = await import('../../src/lib/shioriPrivateBlob.ts');
process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_public123_fixture';
process.env.SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_private123_fixture';
delete process.env.SHIORI_PRIVATE_BLOB_TOKEN;
process.env.SHIORI_PRIVATE_STATE_READY = '1';
const state = {version:1,books:{a:{notes:'árvíz'}},paths:{}};
function setup({badSize=false,badPath=false,badTag=false,stale=false,body=JSON.stringify(state)}={}) {
 const calls=[]; let current=body, tag='"a"';
 globalThis.shioriMock={
  async get(p,o){calls.push('get'); assert.equal(p,path); assert.equal(o.useCache,false); assert.equal(o.access,'private'); return {statusCode:200,blob:{pathname:badPath?'wrong':path,etag:badTag?'bad':tag,size:Buffer.byteLength(current)+(badSize?1:0)},stream:new Response(current).body};},
  async head(){calls.push('head');return {pathname:path,etag:stale?'"stale"':tag,size:Buffer.byteLength(current)};},
  async put(p,b,o){calls.push('put');assert.equal(o.ifMatch,tag);assert.equal(o.access,'private');current=b;tag='"b"';return {pathname:p,etag:tag};}
 }; return calls;
}
test('read-only state uses exactly one fresh GET',async()=>{const calls=setup();assert.deepEqual(JSON.parse(JSON.stringify(await readShioriPrivateState())),state);assert.deepEqual(calls,['get']);});
test('read-only rejects malformed metadata and native schema',async()=>{for(const options of [{badSize:true},{badPath:true},{badTag:true},{body:'{}'}]){const calls=setup(options);await assert.rejects(readShioriPrivateState());assert.deepEqual(calls,['get']);}});
test('CAS preparation and write readback retain HEAD checks',async()=>{let calls=setup({stale:true});await assert.rejects(readShioriPrivateBlob());assert.deepEqual(calls,['get','head']);calls=setup();await updateShioriPrivateBlob(s=>s);assert.deepEqual(calls,['get','head','put','head']);});
test('only pure read callers use the new path',async()=>{const lib=await readFile(new URL('../../src/lib/spiritLibrary.ts',import.meta.url),'utf8');const route=await readFile(new URL('../../src/app/api/admin/spirit/json/route.ts',import.meta.url),'utf8');assert.match(lib,/if \(!options.includePrivate\) return live.library;\s*const state = await readShioriPrivateState\(\)/);assert.match(route,/const state = await readShioriPrivateState\(\)/);assert.match(route,/await readShioriPrivateBlob\(\)/);});
