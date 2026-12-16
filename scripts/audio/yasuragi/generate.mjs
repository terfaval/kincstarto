import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const design = JSON.parse(readFileSync(join(root, 'sprite-map.json'), 'utf8'));
const output = resolve(process.argv[2] ?? join(root, 'generated', 'yasuragi-sprite.mp3'));
assert.match(output, /\.mp3$/i, 'Output must end in .mp3');
const mapOutput = output.replace(/\.mp3$/i, '.json');
assert.notEqual(output, resolve('public/audio/timer/yasuragi-sprite.mp3'), 'Keep the approved runtime asset untouched');
assert.ok(!output.startsWith(resolve(root, 'source-masters') + sep), 'Keep original sources untouched');
assert.equal(design.sampleRate, 48000);
assert.equal(design.silenceStartSec, 60);
assert.equal(design.silenceEndSec, 150);
assert.equal(design.slots.length, 6);
const run = (binary, args) => {
  const result = spawnSync(binary, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`${binary}: ${result.error?.message ?? result.stderr}`);
  return result.stdout + result.stderr;
};
run('ffmpeg', ['-version']);
run('ffprobe', ['-version']);
const inputs = [];
const filters = [];
const parts = [];
let cursor = 0;
for (const [index, slot] of design.slots.entries()) {
  const source = join(root, 'source-masters', slot.source);
  if (!existsSync(source)) throw new Error(`Missing source: ${source}`);
  const hash = createHash('sha256').update(readFileSync(source)).digest('hex');
  assert.equal(hash, slot.sourceSha256, `Source hash: ${slot.source}`);
  const sourceProbe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', source]));
  assert.ok(Math.abs(Number(sourceProbe.format.duration) - slot.durationSec) < 0.12, `Source duration: ${slot.source}`);
  assert.ok(slot.startSec >= cursor && slot.endSec > slot.startSec);
  assert.ok(Math.abs(slot.endSec - slot.startSec - slot.sourceSamples / 48000) < 0.000002);
  assert.ok(slot.fadeOutSec > 0 && slot.fadeOutSec <= slot.durationSec);
  if (index) assert.ok(slot.startSec - cursor >= 3, 'Guard shorter than 3 s');
  if (slot.startSec > cursor) {
    const samples = Math.round((slot.startSec - cursor) * 48000);
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=end_sample=${samples},asetpts=PTS-STARTPTS[g${index}]`);
    parts.push(`[g${index}]`);
  }
  inputs.push('-i', source);
  const fadeStart = Math.max(0, slot.sourceSamples / 48000 - slot.fadeOutSec);
  filters.push(`[${index}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=end_sample=${slot.sourceSamples},asetpts=PTS-STARTPTS,volume=${slot.gainDb}dB,afade=t=out:st=${fadeStart}:d=${slot.fadeOutSec}:curve=qsin[s${index}]`);
  parts.push(`[s${index}]`);
  cursor = slot.endSec;
}
assert.ok(design.silenceStartSec - cursor >= 3);
filters.push(`anullsrc=r=48000:cl=stereo,atrim=end_sample=${Math.round((150 - cursor) * 48000)},asetpts=PTS-STARTPTS[bed]`);
parts.push('[bed]');
filters.push(`${parts.join('')}concat=n=${parts.length}:v=0:a=1[out]`);
mkdirSync(dirname(output), { recursive: true });
run('ffmpeg', ['-hide_banner', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[out]', '-ar', '48000', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '160k', output]);
const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', output]));
assert.ok(Math.abs(Number(probe.format.duration) - 150) < 0.1, 'Unexpected MP3 duration');
const peak = run('ffmpeg', ['-hide_banner', '-i', output, '-af', 'volumedetect', '-f', 'null', '-']);
const match = peak.match(/max_volume:\s*(-?[\d.]+) dB/);
assert.ok(match && Number(match[1]) <= -0.1, 'Digital clipping');
const measureSilence = (start, duration, label) => {
  const result = run('ffmpeg', ['-hide_banner', '-ss', String(start), '-t', String(duration), '-i', output, '-af', 'volumedetect', '-f', 'null', '-']);
  const value = result.match(/max_volume:\s*(-?[\d.]+|-inf) dB/);
  assert.ok(value && (value[1] === '-inf' || Number(value[1]) <= -80), `${label} contains sound`);
  return value[1] === '-inf' ? null : Number(value[1]);
};
for (let index = 0; index < design.slots.length - 1; index++) {
  const a = design.slots[index], b = design.slots[index + 1];
  measureSilence(a.endSec + 0.25, b.startSec - a.endSec - 0.5, `Guard after ${a.id}`);
}
measureSilence(design.slots.at(-1).endSec + 0.25, 60 - design.slots.at(-1).endSec - 0.5, 'Final guard');
const bedPeak = measureSilence(60.25, 87, 'Silent bed');
const report = { format: design.format, sourceMapSha256: createHash('sha256').update(readFileSync(join(root, 'sprite-map.json'))).digest('hex'), outputSha256: createHash('sha256').update(readFileSync(output)).digest('hex'), encoder: run('ffmpeg', ['-version']).split('\n')[0], decodedDurationSec: Number(probe.format.duration), slots: design.slots.map(({ id, startSec, endSec }) => ({ id, startSec, endSec })), silenceStartSec: 60, silenceEndSec: 150, peakDbfs: Number(match[1]), silentBedPeakDbfs: bedPeak };
await import('node:fs/promises').then(({ writeFile }) => writeFile(mapOutput, JSON.stringify(report, null, 2) + '\n'));
console.log(JSON.stringify({ output, mapOutput, sha256: report.outputSha256, encoder: report.encoder }));
