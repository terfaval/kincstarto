# Yasuragi v2 audio asset

Runtime: `public/audio/timer/yasuragi-sprite.mp3`, SHA-256 `89023e0416a58ab869ce6241895b5d6a84c89d38d25bb05c98e48f6cd7efefe4`. It is the owner's prepared reference asset. `scripts/audio/yasuragi/sprite-map.json` records its exact boundaries, gains, fades, source hashes and design checks. The six original source files are preserved under `scripts/audio/yasuragi/source-masters/`; they are not served by the app. The older `meditation-sprite.mp3` remains a separate asset.

## Source provenance

The two added WAVs were selected by the owner. The supplied design record identifies:

| Source | Creator and source page | License stated on source page |
|---|---|---|
| `chime.wav` | jgreer, [Chime sound](https://freesound.org/people/jgreer/sounds/333629/) | CC0, checked 2026-12-15 |
| `singing-bowl-strike.wav` | Qvantor, [Singing Bowl Strike](https://freesound.org/people/Qvantor/sounds/879800/) | CC0, checked 2026-12-15 |

The supplied source identification rests on the owner's selection, filename and duration; it is not an independently downloaded original hash comparison. No new license assertion is made for the four older recordings.

## Regeneration

Install local FFmpeg with `ffmpeg` and `ffprobe` on `PATH`, including `libmp3lame`. Then, from the repository root:

```powershell
node scripts/audio/yasuragi/generate.mjs
```

The generator reads the declarative design record, checks all source hashes, sample counts, slot order and three-second guards, creates `scripts/audio/yasuragi/generated/yasuragi-sprite.mp3` and a JSON timing/encoder report, and measures decoded duration, peak and the silent bed. It never writes the approved public asset or the source masters. Replacing the public asset requires a separate listening decision. A different FFmpeg/LAME build can change MP3 bytes even when the decoded audio is acceptably equivalent; compare decoded samples or waveform measurements separately from SHA-256. The prepared sprite is the implementation reference, not an automatic generator output.

## Browser limitation

The one-element player monitors `timeupdate` and a 100 ms timer and seeks into the silent bed at each slot boundary. Each slot has at least three seconds of guard silence. A hidden tab stops the audio session. Browser seek timing, background suspension and delayed JavaScript can still postpone both monitors. If JavaScript is suspended beyond the guard interval while media playback continues, the next slot could become audible. A strict guarantee would require a separately approved audio architecture such as decoded buffers with scheduled source stops; this ticket keeps the existing gesture-unlocked media-element model.
