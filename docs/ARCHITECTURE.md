# SpoilerShield architecture

## The one idea

Deliver on the **match clock, not the wall clock**. Every deliverable carries a
stamp: the match-clock moment it belongs to. A per-viewer scheduler holds each
item until that viewer's screen reaches the stamp. That single inversion makes
spoiler-free notifications, reactions and chat fall out of one primitive.

```
                       ┌────────────────────────┐
   TxLINE scores SSE ─▶│  FeedSource (seam)     │──▶ headline events
   (or recorded        │  ReplayFeedSource      │        │ stamped with
    fixture replay)    │  TxLineLiveSource      │        │ match-clock t
                       └────────────────────────┘        ▼
                                              ┌─────────────────────┐
   chat / reactions ─── stamped with ────────▶│  DelayScheduler     │ one per
   (from any viewer)    sender's stream pos   │  offset + held queue│ viewer
                                              └─────────┬───────────┘
                                                        │ released when
                                                        ▼ viewer reaches stamp
                                              notifications · chat · reactions
```

## Components

### BroadcastClock (`js/scheduler.js`)
Ground truth timebase. In the demo it advances from `requestAnimationFrame`
with a speed control; in production it is simply the TxLINE server timeline —
messages arrive when they arrive, each carrying `Ts` and `Clock.Seconds`.

### DelayScheduler (`js/scheduler.js`) — the product
Per viewer: a calibrated `offset` (seconds behind ground truth) and a queue of
`{stamp, deliver}` items.

- `streamPosition()` = ground truth − offset: where we believe this viewer's
  screen is.
- `schedule(stamp, deliver)`: uncalibrated viewers get items on arrival —
  today's push-notification behaviour, kept deliberately so the demo shows the
  problem. Calibrated viewers get items held until `streamPosition() ≥ stamp`.
- `calibrate(anchorStamp)`: one tap. The viewer taps "this just happened on my
  screen" on a goal notification; the anchor is that goal's match-clock stamp,
  so `offset = groundTruth − anchorStamp`. The spoiling notification itself is
  the calibration affordance. Tap latency inflates the offset by a second or
  two, which errs late — the shield may deliver slightly after your moment,
  never before.

### Feed seam (`js/source.js`)
`FeedSource` interface: `start(onMessage)` / `stop()`.

- `ReplayFeedSource` — replays the recorded fixture against the
  BroadcastClock. Deterministic; same run every time.
- `TxLineLiveSource` — the production path: TxLINE scores SSE
  (`GET /api/scores/stream`, `Authorization: Bearer <guest JWT>` +
  `X-Api-Token`), heartbeat-aware SSE parsing, and `defaultMapMessage()` which
  maps a raw scores message to the internal shape. The match-clock stamp comes
  straight from the feed's `Clock.Seconds` — TxLINE carrying the running clock
  in-band is exactly what makes this product possible.

Nothing downstream of the seam knows which source is plugged in.

### Fixture (`js/fixture.js`)
Synthetic, labelled as such in the UI. Each message's `tx` payload follows the
real scores-stream schema: snake_case `Action` vocabulary (`goal`,
`yellow_card`, `var`, `shot`, `free_kick`, `comment`…), `StatusId` phases 1–5
(NS/H1/HT/H2/F), `Confirmed` on goals (the VAR flow), nested `Score`
participant totals, and cumulative numeric `Stats` keys. A 90-minute arc is
time-compressed to ~190s of broadcast so a visitor sees kickoff → spoiler →
calibration → shielded goals → full-time inside three minutes.

### Chat semantics
A message is stamped with its **sender's** stream position at send time.
Consequences, all emergent from the one primitive:

- Fast-feed friends' messages are held for delayed viewers until their screen
  catches up — the group chat "replays" in perfect sync with each screen.
- A delayed viewer's messages stamp in *their* past, so everyone else receives
  them immediately; the shield only ever holds, never reveals.
- The sender always sees their own message instantly (their stamp is, by
  definition, at their own position).

### Demo-lens honesty layer
The demo simulates reality (Sam's screen is truly 45s behind) and annotates
spoilers by comparing delivery time against the *simulated screen* — a value
the product never sees. Tags only fire when the gap actually contains a
reveal-worthy event (goal/card/VAR), so pre-match banter arriving early is not
called a spoiler. The narrator strip reads state; it never drives it.

## What changes to go live

1. Credentials: guest JWT (`POST /auth/guest/start`) + API token
   (`POST /api/token/activate` after on-chain subscription).
2. Swap `ReplayFeedSource` → `TxLineLiveSource` (one constructor call in
   `main.js`).
3. Stamps become `Clock.Seconds` from live messages (already what
   `defaultMapMessage` does); the BroadcastClock position follows the live
   feed instead of RAF.

The scheduler, calibration, chat semantics, and UI are unchanged.

## Deliberate scope cuts (hackathon YAGNI)

- No backend, no accounts, no database — the delivery engine is client-side;
  a production multi-user version would move the scheduler into a push service
  keyed by each user's calibrated offset.
- No push infrastructure — panes simulate two phones side by side.
- Commercial tier (premium, sync-as-API) stated in the README, not built.
