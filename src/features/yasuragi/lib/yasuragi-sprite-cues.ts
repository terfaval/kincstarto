/** One gesture-unlocked media element for the Yasuragi sprite. Times are seconds. */
export const YASURAGI_SLOTS = {
  "opening-signature": [0, 7],
  "bell-hit-root-chakra": [10, 17],
  chime: [20, 21.578667],
  "singing-bowl-strike": [25, 36.729563],
  windchime: [40, 47],
  "singing-bowl-hit": [50, 57],
} as const;
export type YasuragiCueId = keyof typeof YASURAGI_SLOTS;

const SILENCE = 60.25;
const LOOP_BEFORE = 148;

export class YasuragiSpriteCues {
  private audio: HTMLAudioElement | null = null;
  private timer: number | null = null;
  private timerWindow: Window | null = null;
  private cue: { id: YasuragiCueId; done: () => void } | null = null;
  private missing: (() => void) | null = null;
  private playing = false;
  private disposed = false;
  private attempt = 0;
  private media(): HTMLAudioElement | null {
    if (this.disposed || typeof Audio === "undefined") return null;
    if (this.audio) return this.audio;
    const audio = new Audio();
    audio.preload = "auto";
    audio.volume = 0.7;
    audio.src = "/audio/timer/yasuragi-sprite.mp3";
    // Visibility is not a media failure. Keep the same unlocked session across tabs.
    audio.ontimeupdate = () => this.monitor();
    audio.onseeked = () => this.monitor();
    audio.onerror = () => this.fail();
    audio.onended = () => this.fail();
    this.audio = audio;
    return audio;
  }

  private seek(position: number): boolean {
    try { if (!this.audio) return false; this.audio.currentTime = position; return true; }
    catch { this.fail(); return false; }
  }

  private fail() {
    if (!this.playing) return;
    const missing = this.missing;
    this.stopSources();
    missing?.();
  }

  private monitor() {
    const audio = this.audio;
    if (!this.playing || !audio || audio.paused || audio.seeking) return;
    const position = audio.currentTime;
    if (this.cue) {
      const { id, done } = this.cue;
      const [start, end] = YASURAGI_SLOTS[id];
      if (position < start - 0.05 || position >= end) {
        this.cue = null;
        done();
        // A pending cue may start synchronously in done(). In that case a
        // silence seek here would race its cue seek in real browsers.
        if (this.playing && !this.cue) this.seek(SILENCE);
      }
    } else if (position < 60 || position >= LOOP_BEFORE) this.seek(SILENCE);
  }

  /** Move only the boundary monitor when Document PiP becomes the visible
   * window. The media element and its playing session remain untouched. */
  setMonitorWindow(host: Window) {
    if (this.disposed || (this.timerWindow === host && this.timer !== null)) return;
    if (this.timer !== null && this.timerWindow) this.timerWindow.clearInterval(this.timer);
    this.timerWindow = host;
    this.timer = this.playing ? host.setInterval(() => this.monitor(), 100) : null;
  }

  startSession(id: YasuragiCueId | null, onMissing: () => void, onDone: () => void = () => {}) {
    this.stopSources();
    const audio = this.media();
    if (!audio) { onMissing(); return; }
    this.missing = onMissing;
    this.playing = true;
    this.cue = id ? { id, done: onDone } : null;
    if (!this.seek(id ? YASURAGI_SLOTS[id][0] : SILENCE)) return;
    if (this.timer === null && typeof window !== "undefined") this.setMonitorWindow(this.timerWindow ?? window);
    const attempt = ++this.attempt;
    try { void audio.play().catch(() => { if (this.attempt === attempt) this.fail(); }); }
    catch { this.fail(); }
  }

  playStageCue(id: YasuragiCueId, onDone: () => void, onMissing: () => void) {
    const audio = this.audio;
    if (!this.playing || !audio || audio.paused) { onMissing(); return; }
    this.missing = onMissing;
    this.cue = { id, done: onDone };
    this.seek(YASURAGI_SLOTS[id][0]);
  }

  stopSources() {
    ++this.attempt;
    this.playing = false;
    this.cue = null;
    this.missing = null;
    this.audio?.pause();
  }

  dispose() {
    if (this.disposed) return;
    this.stopSources();
    this.disposed = true;
    if (this.timer !== null) this.timerWindow?.clearInterval(this.timer);
    this.timer = null;
    this.timerWindow = null;
    if (this.audio) {
      this.audio.ontimeupdate = this.audio.onseeked = this.audio.onerror = this.audio.onended = null;
      this.audio.removeAttribute("src");
      this.audio.load();
      this.audio = null;
    }
  }
}
