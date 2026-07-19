// Feed sources. Everything downstream of here (scheduler, viewers, UI) only
// knows the FeedSource interface — swap ReplayFeedSource for TxLineLiveSource
// and the product is running on live World Cup data.
//
//   interface FeedSource {
//     start(onMessage: (msg) => void): void
//     stop(): void
//   }

// ── Demo source ──────────────────────────────────────────────────────────────
// Replays the recorded TxLINE-shaped fixture against a controllable broadcast
// clock. Deterministic: same input, same timing, every run.
export class ReplayFeedSource {
  constructor(feed, clock) {
    this.feed = feed;
    this.clock = clock; // BroadcastClock — the demo's ground-truth timebase
    this.cursor = 0;
    this.onMessage = null;
    this.unsubscribe = null;
  }

  start(onMessage) {
    this.onMessage = onMessage;
    this.unsubscribe = this.clock.subscribe((now) => this.pump(now));
  }

  pump(now) {
    while (this.cursor < this.feed.length && this.feed[this.cursor].t <= now) {
      this.onMessage(this.feed[this.cursor]);
      this.cursor += 1;
    }
  }

  reset() {
    this.cursor = 0;
  }

  stop() {
    this.unsubscribe?.();
  }
}

// ── Live source (the production seam) ────────────────────────────────────────
// Consumes the real TxLINE scores SSE stream. Not exercised in the hosted
// demo (no credentials in this build) but wired to the documented contract:
//
//   endpoint  GET https://txline.txodds.com/api/scores/stream   (mainnet)
//             GET https://txline-dev.txodds.com/api/scores/stream (devnet)
//   headers   Authorization: Bearer <guest JWT>   (POST /auth/guest/start)
//             X-Api-Token: <api token>            (POST /api/token/activate,
//                                                  after on-chain subscription)
//             Accept: text/event-stream
//
// A real scores message looks like:
//
//   {"FixtureId":17588223,"Action":"goal","Id":551,"Ts":1781834989957,
//    "Seq":592,"StatusId":4,"Type":"Soccer","Confirmed":false,
//    "Clock":{"Running":true,"Seconds":2980},
//    "Score":{"Participant1":{"H2":{"Goals":1},"Total":{"Goals":1}},…},
//    "Data":{},"Stats":{"1":1,"3001":1,…}}
//
// which is already the `tx` payload our internal messages carry — mapping is
// one small function. Crucially, TxLINE carries the running match clock
// in-band (Clock.Seconds): the stamp SpoilerShield schedules against comes
// straight from the feed, no extra clock source needed.
export function defaultMapMessage(raw) {
  const goals = (p) => raw.Score?.[`Participant${p}`]?.Total?.Goals ?? 0;
  return {
    t: raw.Clock?.Seconds ?? 0, // match-clock stamp, direct from the feed
    kind: ['goal', 'yellow_card', 'red_card', 'var', 'kickoff', 'status'].includes(raw.Action)
      ? 'headline' : 'moment',
    icon: { goal: '⚽', yellow_card: '🟨', red_card: '🟥', var: '📺' }[raw.Action] ?? '•',
    title: raw.Action.replaceAll('_', ' '),
    text: raw.Data?.Text ?? '',
    score: [goals(1), goals(2)],
    tx: raw,
  };
}

export class TxLineLiveSource {
  constructor({ baseUrl = 'https://txline.txodds.com', jwt, apiToken, mapMessage = defaultMapMessage }) {
    this.baseUrl = baseUrl;
    this.jwt = jwt;
    this.apiToken = apiToken;
    this.mapMessage = mapMessage;
    this.abort = null;
  }

  async start(onMessage) {
    this.abort = new AbortController();
    const res = await fetch(`${this.baseUrl}/api/scores/stream`, {
      headers: {
        Authorization: `Bearer ${this.jwt}`,
        'X-Api-Token': this.apiToken,
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      signal: this.abort.signal,
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop();
      for (const frame of frames) {
        const data = frame
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('\n');
        if (!data) continue; // heartbeat
        onMessage(this.mapMessage(JSON.parse(data)));
      }
    }
  }

  stop() {
    this.abort?.abort();
  }
}
