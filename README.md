# 🛡 SpoilerShield

**Your stream is behind. Your phone isn't. Fix it with one tap.**

Every fan knows the moment: your streaming service runs 20–90 seconds behind the
world, and a push notification — or the group chat — spoils the goal before your
screen shows it. No sports app solves this, because they all deliver on
*wall-clock* time.

SpoilerShield inverts that. Using the TxLINE real-time feed as ground truth, it
stamps **every deliverable — goal alerts, reactions, group-chat messages — with
the match-clock moment it belongs to**, and a per-viewer scheduler releases each
one exactly when *your* screen reaches that moment. Calibration is one tap:
when a goal appears on your screen, tap **"this just happened on my screen"** on
the very notification that would have spoiled you — the gap between the feed and
your tap *is* your delay.

**Live demo:** https://spoilershield.vercel.app · **Demo video:** see submission

## The demo

Two simulated fans watch the same World Cup quarter-final:

- **Maya** — at the stadium, fast feed, +0s.
- **Sam** — streaming at home, screen 45s behind.

Auto-pilot runs the full story: Sam gets spoiled once (the problem), calibrates
with one tap (the product), and every subsequent goal, VAR check, chat message
and reaction lands perfectly synced to his own screen (the payoff). Watch the
timeline rail up top — held events sit visibly in the gap between TxLINE ground
truth and Sam's playhead. Switch off auto-pilot to drive both panes yourself:
send chat messages, fire reactions, tap the sync button on your own timing.

The fixture is a **synthetic, time-compressed recording labelled as such in the
UI** — a 90-minute match arc replayed in ~3 minutes. No fake liveness: the demo
says exactly what it is.

## The mechanic (why this is novel)

```
wall-clock delivery (every sports app today):
  event happens → push everyone immediately → delayed viewers get spoiled

match-clock delivery (SpoilerShield):
  event happens → stamp with match-clock moment (TxLINE Clock.Seconds)
               → each viewer's scheduler holds it
               → release when THAT viewer's screen reaches the stamp
```

Chat works the same way: a message is stamped with the moment its *sender* was
watching, so a friend on a fast feed can scream GOAL and a delayed friend reads
it exactly when their own screen shows that goal. Nobody's group chat runs
ahead of their screen. Messages from delayed viewers stamp in the past, so they
deliver to everyone else instantly — the shield only ever *holds*, never
*reveals*.

## TxLINE integration

TxLINE carries the running match clock in-band (`Clock.Seconds`) plus a
sequenced event feed (`Seq`, `Ts`, `Action`, `StatusId`, `Confirmed`,
cumulative `Stats`) — which is precisely what makes match-clock stamping
possible without any extra clock source.

- `js/source.js` — the feed seam. `ReplayFeedSource` replays the recorded
  TxLINE-shaped fixture; `TxLineLiveSource` consumes the real scores SSE stream
  (`GET /api/scores/stream`, guest JWT + `X-Api-Token`) through the same
  interface. Nothing downstream knows which is plugged in.
- `js/fixture.js` — the synthetic fixture; every message's `tx` payload follows
  the real scores-stream schema (snake_case actions, StatusId phases 1–5,
  nested `Score`, numeric `Stats` keys).
- `js/decoder.js` — decodes TxLINE's numeric stat encoding
  (`periodPrefix + baseKey`, e.g. `1001` = participant 1 first-half goals).
- `js/scheduler.js` — the core: `BroadcastClock` (ground truth) +
  `DelayScheduler` (per-viewer offset + held queue + one-tap calibration).
- `js/viewer.js`, `js/main.js`, `index.html` — the two-viewer demo UI.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design, including
what changes (very little) to run this against the live feed.

## Run it

Static site, no build step, no dependencies:

```bash
python3 -m http.server 8080
# → http://localhost:8080
```

To point it at live TxLINE data you supply credentials to `TxLineLiveSource`
(see `.env.example` for the shape); the demo intentionally ships without any.

## Commercial path (stated, not built)

- **Premium fan tier** — multi-match shield, watch-party rooms, custom delay
  profiles per device/provider.
- **Sync-as-API** — the per-user delay-scheduled delivery engine as an SDK for
  chat apps, betting apps and broadcasters who today spoil their own users;
  white-label "shielded notifications" for any TxLINE consumer.

## Honesty notes

- Synthetic fixture, labelled in-UI; no live TxODDS credentials in this build.
- Nothing on-chain in this MVP; TxLINE's on-chain verifiability is upstream of
  our feed seam.

Built for the Superteam Earn × TxODDS World Cup Hackathon 2026 —
Consumer & Fan Experiences track.
