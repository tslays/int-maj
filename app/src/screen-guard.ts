/**
 * The screen guard: a check that the page really fills the screen, and a way
 * out when it does not.
 *
 * Turn an iPhone sideways too soon after the home-screen app opens and iOS can
 * keep the portrait layout's status-bar band: the page sits below a dark strip
 * and the table is not full screen. iOS sends no clear event for it, so the
 * guard measures instead. After every rotate, resize or resume, and every few
 * seconds in between, it compares what the page has (the body's box, the
 * window, the visual viewport) with what it should have; on a mismatch it
 * tries ever firmer remedies until the numbers agree.
 */

/** What the guard looks at; every number is in CSS pixels. */
export interface ScreenMeasures {
  innerWidth: number;
  innerHeight: number;
  /** The display's size, either way round: iOS reports it upright whichever way the phone is held. */
  screenWidth: number;
  screenHeight: number;
  /** The page root (the body, pinned to the window by `position: fixed; inset: 0`). */
  bodyLeft: number;
  bodyTop: number;
  bodyWidth: number;
  bodyHeight: number;
  scrollX: number;
  scrollY: number;
  /** The visual viewport, or null where the browser has none. */
  visual: { offsetLeft: number; offsetTop: number; scale: number } | null;
  /** A home-screen iPhone app: the one place the page must fill the whole display. */
  fullScreenPhone: boolean;
  /** The keyboard is open: it legitimately moves the visual viewport. */
  typing: boolean;
}

/** What is wrong, in the order the guard asks. */
export type ScreenFault = "offset" | "size" | "short" | "scrolled" | "panned";

/** A pixel or two of rounding is not a fault. */
const SLACK = 2;

/** The first thing wrong with the page's fit to the screen, or null when it fits. */
export function screenFault(m: ScreenMeasures): ScreenFault | null {
  if (m.typing) return null;
  // The body sits below or beside the window's corner: the gap at the top.
  if (Math.abs(m.bodyLeft) > 1 || Math.abs(m.bodyTop) > 1) return "offset";
  // The body is not the window's size: a layout that is not the one the window has.
  if (Math.abs(m.bodyWidth - m.innerWidth) > SLACK || Math.abs(m.bodyHeight - m.innerHeight) > SLACK) return "size";
  // A home-screen iPhone held sideways has no bars: the window is the display's short side.
  if (m.fullScreenPhone && m.innerWidth > m.innerHeight) {
    if (m.innerHeight < Math.min(m.screenWidth, m.screenHeight) - SLACK) return "short";
  }
  if (m.scrollX !== 0 || m.scrollY !== 0) return "scrolled";
  if (m.visual !== null && m.visual.scale <= 1.01 && (Math.abs(m.visual.offsetLeft) > 1 || Math.abs(m.visual.offsetTop) > 1)) return "panned";
  return null;
}

/** The remedies, gentlest first; fault number n (from 1) runs the nth, the last one repeats. */
export type Remedy = "refit" | "reflow" | "viewport-meta";
const LADDER: Remedy[] = ["refit", "reflow", "viewport-meta"];

/** The remedy for the nth fault in a row, counting from 1. */
export function remedyFor(faultsInARow: number): Remedy {
  return LADDER[Math.min(Math.max(faultsInARow, 1), LADDER.length) - 1]!;
}

/** Milliseconds after a trigger at which the guard looks: iOS settles its layout late and in steps. */
export const CHECKS = [0, 60, 160, 320, 600, 1000, 1600, 2500, 4000, 6000];
/** How often the guard looks with no trigger, which catches a fault that came with no event. */
export const WATCH_MS = 2000;
/** The watch starts a new round of remedies at most this often. */
export const ROUND_GAP_MS = 10_000;
/** The viewport-meta remedy runs at most this often in one stretch of faults, and its own resize is ignored this long. */
export const MAX_NUDGES = 3;
export const NUDGE_QUIET_MS = 150;
/** A reload for a stuck screen is tried once in this long. */
export const RELOAD_GAP_MS = 60_000;
export const RELOAD_KEY = "int-maj.screen-reload";

/** Whether a stuck screen may be reloaded now, given when it last was (null: never). */
export function mayReload(lastReload: number | null, now: number): boolean {
  return lastReload === null || now - lastReload >= RELOAD_GAP_MS || now < lastReload;
}

/* ------------------------------------------------------------ in the page */

export interface ScreenGuardHooks {
  /** Re-fits the canvas to its container (the stage's `frame`). */
  refit(): void;
  /** Whether the page may be reloaded now without losing anything: the start screen is open. */
  canReload(): boolean;
}

function measure(): ScreenMeasures {
  const body = document.body.getBoundingClientRect();
  const visual = window.visualViewport;
  const active = document.activeElement;
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screenWidth: screen.width,
    screenHeight: screen.height,
    bodyLeft: body.left,
    bodyTop: body.top,
    bodyWidth: body.width,
    bodyHeight: body.height,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    visual: visual ? { offsetLeft: visual.offsetLeft, offsetTop: visual.offsetTop, scale: visual.scale } : null,
    fullScreenPhone:
      /iPhone/.test(navigator.userAgent) &&
      (matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true),
    typing:
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      (active instanceof HTMLElement && active.isContentEditable),
  };
}

/** Asks iOS to lay the page out again: the viewport meta is changed for a moment and put back. */
function nudgeViewportMeta(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta === null) return;
  const original = meta.content;
  meta.content = "width=device-width, initial-scale=1";
  setTimeout(() => {
    meta.content = original;
  }, 40);
}

/** Forces a layout pass: the body is taken out of the page for one frame's worth of work and put back. */
function reflowBody(): void {
  const body = document.body;
  const display = body.style.display;
  body.style.display = "none";
  void body.offsetHeight;
  body.style.display = display;
}

function reloadOnce(): void {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY));
    if (!mayReload(Number.isFinite(last) && last > 0 ? last : null, Date.now())) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // No session storage (a private window): a reload could repeat, so none.
    return;
  }
  location.reload();
}

/**
 * Starts the guard. Not in the `?phone` frame, where the body is inset on
 * purpose.
 */
export function installScreenGuard(hooks: ScreenGuardHooks): void {
  if (document.documentElement.classList.contains("phone-frame")) return;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let faultsInARow = 0;
  let nudges = 0;
  let nudgedAt = -Infinity;
  let running = false;
  let lastRound = -Infinity;

  const apply = (remedy: Remedy): void => {
    window.scrollTo(0, 0);
    if (remedy === "reflow") reflowBody();
    // The meta change makes iOS resize the window, which starts a round of its
    // own: it is tried a few times only, and its own resize is not answered.
    if (remedy === "viewport-meta" && nudges < MAX_NUDGES) {
      nudges += 1;
      nudgedAt = performance.now();
      nudgeViewportMeta();
    }
    hooks.refit();
  };

  /** One look: a fault earns the next remedy; a fit ends the run of faults. */
  const check = (): boolean => {
    if (document.visibilityState === "hidden") return true;
    const fault = screenFault(measure());
    if (fault === null) {
      faultsInARow = 0;
      nudges = 0;
      return true;
    }
    faultsInARow += 1;
    apply(remedyFor(faultsInARow));
    return false;
  };

  /** A round of looks over the next seconds, replacing one that is still running. */
  const settle = (): void => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    running = true;
    lastRound = performance.now();
    CHECKS.forEach((delay, index) => {
      timers.push(
        setTimeout(() => {
          const fine = check();
          if (index === CHECKS.length - 1) {
            running = false;
            // Every remedy tried and the page still does not fill the screen.
            if (!fine && hooks.canReload()) reloadOnce();
          }
        }, delay),
      );
    });
  };

  const onEvent = (): void => {
    if (performance.now() - nudgedAt < NUDGE_QUIET_MS) return;
    settle();
  };
  window.addEventListener("orientationchange", onEvent);
  window.addEventListener("resize", onEvent);
  window.addEventListener("pageshow", onEvent);
  window.addEventListener("focus", onEvent);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") onEvent();
  });
  window.visualViewport?.addEventListener("resize", onEvent);

  // The watch: a fault that arrived with no event still starts a round.
  setInterval(() => {
    if (running || document.visibilityState === "hidden") return;
    if (performance.now() - lastRound < ROUND_GAP_MS) return;
    if (screenFault(measure()) !== null) settle();
  }, WATCH_MS);

  // The first look, once the page has laid itself out; a quick turn right after launch is the case that matters.
  settle();
}
