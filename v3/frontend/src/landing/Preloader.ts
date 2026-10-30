import { gsap } from 'gsap';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(SplitText);

const MIN_MS = 1100;

/**
 * Drives the static preloader in index.html. The counter follows real progress (fonts, GPU tier,
 * target generation, shader pre-warm, warm frames), eases toward it and never goes backwards.
 */
export class Preloader {
  readonly done: Promise<void>;
  private readonly el: HTMLElement | null;
  private readonly count: HTMLElement | null;
  private readonly bar: HTMLElement | null;
  private fonts = 0;
  private engine = 0;
  private shown = 0;
  private last = -1;
  private readonly start = performance.now();
  private resolve!: () => void;
  private finished = false;

  constructor() {
    this.el = document.getElementById('tt-preloader');
    this.count = document.getElementById('tt-pre-count');
    this.bar = document.getElementById('tt-pre-bar');
    this.done = new Promise((r) => (this.resolve = r));
    gsap.ticker.add(this.tick);
  }

  setFonts(v: number) {
    this.fonts = Math.max(this.fonts, v);
  }

  setEngine(v: number) {
    this.engine = Math.max(this.engine, v);
  }

  private tick = () => {
    const real = 0.15 * this.fonts + 0.85 * this.engine;
    const target = Math.min(real, (performance.now() - this.start) / MIN_MS);
    this.shown += (target - this.shown) * 0.14;
    if (target - this.shown < 0.003) this.shown = target;
    const n = Math.floor(this.shown * 100 + 1e-6);
    if (n !== this.last) {
      this.last = n;
      if (this.count) this.count.textContent = String(n).padStart(3, '0');
      if (this.bar) this.bar.style.transform = `scaleX(${this.shown.toFixed(3)})`;
    }
    // the signature (index.html) must finish writing first; if it can't run, it reports done at once
    const sig = (window as unknown as { __ttSig?: { done: boolean } }).__ttSig;
    if (!this.finished && real >= 1 && this.shown >= 1 && (!sig || sig.done)) {
      this.finished = true;
      gsap.ticker.remove(this.tick);
      this.resolve();
    }
  };

  /** The signature (or, if it couldn't run, the wordmark's characters) leaves, then the overlay goes; the shader wipe takes over. */
  async exit(reduced: boolean) {
    const el = this.el;
    if (!el) return;
    const mark = el.querySelector<HTMLElement>('.tt-pre__mark');
    const sigEl = el.querySelector<HTMLElement>('.tt-pre__sig');
    const foot = el.querySelector<HTMLElement>('.tt-pre__foot');
    const bar = el.querySelector<HTMLElement>('.tt-pre__bar');
    const typeset = el.classList.contains('tt-sigfail'); // the signature couldn't run: the wordmark was shown
    if (reduced || (!sigEl && !mark)) {
      await gsap.to(el, { opacity: 0, duration: 0.4 });
    } else if (!typeset && sigEl) {
      // the signature and its caption rise and fade together; the counter and the bar go as before
      const tl = gsap.timeline();
      tl.to(sigEl, { y: -12, opacity: 0, duration: 0.4, ease: 'power1.in' }, 0);
      tl.to([foot, bar], { opacity: 0, duration: 0.3, ease: 'power1.out' }, 0.1);
      await tl;
    } else if (mark) {
      const split = SplitText.create(mark, { type: 'chars', mask: 'chars' });
      const tl = gsap.timeline();
      tl.to(split.chars, { yPercent: -110, duration: 0.5, ease: 'expo.in', stagger: 0.022 }, 0);
      tl.to([foot, bar], { opacity: 0, duration: 0.3, ease: 'power1.out' }, 0.1);
      await tl;
    }
    el.remove();
  }

  dispose() {
    gsap.ticker.remove(this.tick);
  }
}
