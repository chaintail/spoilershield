// The SpoilerShield core: a broadcast clock plus a per-viewer delay-scheduled
// delivery queue.
//
// The inversion that makes this work: every deliverable — goal notification,
// chat message, emoji reaction — is stamped with the MATCH-CLOCK moment it
// belongs to, not the wall-clock moment it was produced. Delivery for a viewer
// happens when THAT VIEWER'S stream reaches the stamp, so nobody's phone runs
// ahead of their screen.

// ── BroadcastClock ───────────────────────────────────────────────────────────
// Ground truth. In the demo it advances at a controllable speed from
// requestAnimationFrame; in production this is simply the TxLINE server
// timeline (message `ts`). Subscribers get the current position every tick.
export class BroadcastClock {
  constructor() {
    this.position = 0; // seconds since kickoff on the broadcast timeline
    this.speed = 1;
    this.running = false;
    this.listeners = new Set();
    this.lastFrame = null;
    this.raf = null;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    const tick = (nowMs) => {
      if (!this.running) return;
      const dt = (nowMs - this.lastFrame) / 1000;
      this.lastFrame = nowMs;
      this.position += dt * this.speed;
      for (const fn of this.listeners) fn(this.position);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  pause() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
  }

  reset() {
    this.position = 0;
    this.lastFrame = performance.now();
  }
}

// ── DelayScheduler ───────────────────────────────────────────────────────────
// One per viewer. Holds that viewer's calibrated offset and a queue of
// stamped deliverables; releases each item when the viewer's estimated
// stream position reaches the item's stamp.
//
// Uncalibrated viewers get items on arrival — exactly what push notifications
// do today, and exactly the failure mode SpoilerShield exists to fix. The
// demo leans into that: viewer B gets spoiled once, calibrates with one tap,
// and is never spoiled again.
export class DelayScheduler {
  constructor(clock) {
    this.clock = clock;
    this.offset = null; // seconds behind ground truth; null = uncalibrated
    this.queue = [];    // [{stamp, deliver}]
    this.unsubscribe = null;
  }

  start() {
    this.unsubscribe = this.clock.subscribe(() => this.flush());
  }

  get calibrated() {
    return this.offset !== null;
  }

  // The viewer's estimated stream position: where we believe their screen is.
  streamPosition() {
    return this.clock.position - (this.offset ?? 0);
  }

  // One-tap calibration. The viewer taps "that just happened on my screen"
  // the moment a known anchor event (the latest goal) appears for them.
  // Their screen is AT the anchor, ground truth is at clock.position, so the
  // gap between the two IS their delay. One tap, no settings screen.
  calibrate(anchorStamp) {
    this.offset = Math.max(0, this.clock.position - anchorStamp);
    this.flush();
    return this.offset;
  }

  // Queue a deliverable stamped against the match clock.
  schedule(stamp, deliver) {
    if (!this.calibrated || stamp <= this.streamPosition()) {
      // Uncalibrated → deliver on arrival (today's spoiler behaviour).
      // Stamp already reached → the moment is in this viewer's past; deliver.
      deliver({ held: false });
      return;
    }
    this.queue.push({ stamp, deliver });
    this.queue.sort((a, b) => a.stamp - b.stamp);
  }

  flush() {
    if (!this.queue.length) return;
    const pos = this.streamPosition();
    while (this.queue.length && this.queue[0].stamp <= pos) {
      const item = this.queue.shift();
      item.deliver({ held: true });
    }
  }

  heldCount() {
    return this.queue.length;
  }

  heldItems() {
    return [...this.queue];
  }

  reset() {
    this.offset = null;
    this.queue = [];
  }

  stop() {
    this.unsubscribe?.();
  }
}
