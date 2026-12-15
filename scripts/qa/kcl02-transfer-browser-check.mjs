import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createAdminSession } from '../../src/lib/adminSession.ts';

const browser = 'http://127.0.0.1:9228';
const app = 'http://127.0.0.1:3121';
const mode = process.argv[2] === 'cloud' ? 'cloud' : 'local';
const version = await (await fetch(`${browser}/json/version`)).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
let sequence = 0;
const waiting = new Map();
ws.addEventListener('message', event => {
  const data = JSON.parse(event.data);
  if (!data.id) return;
  const pending = waiting.get(data.id);
  if (!pending) return;
  waiting.delete(data.id);
  if (data.error) pending.reject(new Error(data.error.message)); else pending.resolve(data.result);
});
function send(method, params = {}, sessionId) {
  const id = ++sequence;
  const promise = new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return promise;
}
const target = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Network.enable', {}, sessionId);
await send('Network.setCookie', { name: 'kinc_admin_session', value: createAdminSession('kcl02-isolated-browser-fixture', false),
  url: app, httpOnly: true, sameSite: 'Lax' }, sessionId);
for (const [label, width, height, mobile] of [['desktop', 1280, 900, false], ['mobile', 420, 900, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }, sessionId);
  await send('Page.navigate', { url: `${app}/admin/kiadasok` }, sessionId);
  await new Promise(resolve => setTimeout(resolve, 5000));
  const evaluation = await send('Runtime.evaluate', { expression: `({url:location.href,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,
    transfer:document.body.innerText.includes('${mode === 'cloud' ? 'Online műhelyek · Yasuragi felhőtervezetek' : 'Online tartalmak átvétele'}'),
    action:document.body.innerText.includes('${mode === 'cloud' ? 'Átadási csomag letöltése' : 'Csomag előellenőrzése'}'),
    cleanup:document.body.innerText.includes('${mode === 'cloud' ? 'Felhőtárhely · Yasuragi' : 'Átvett tartalmak · archiválás'}')})`, returnByValue: true }, sessionId);
  const facts = evaluation.result.value;
  if (!facts.transfer || !facts.action || !facts.cleanup || facts.scrollWidth > facts.viewport || facts.url.includes('/login'))
    throw new Error(`${label} browser check failed: ${JSON.stringify(facts)}`);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId);
  const path = join(process.env.TEMP ?? '.', `kcl02-transfer-${mode}-${label}.png`);
  await writeFile(path, Buffer.from(shot.data, 'base64'));
  process.stdout.write(`${label}: ${JSON.stringify(facts)} screenshot=${path}\n`);
  await send('Runtime.evaluate', { expression: `document.querySelector('[aria-label="${mode === 'cloud' ? 'Felhőtárhely ürítése' : 'Átvett tartalmak archiválása'}"]')?.scrollIntoView()`, returnByValue: true }, sessionId);
  const cleanupShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId);
  const cleanupPath = join(process.env.TEMP ?? '.', `kcl02-cleanup-${mode}-${label}.png`);
  await writeFile(cleanupPath, Buffer.from(cleanupShot.data, 'base64'));
  process.stdout.write(`cleanup screenshot=${cleanupPath}\n`);
}
await send('Target.closeTarget', { targetId: target.targetId });
ws.close();
