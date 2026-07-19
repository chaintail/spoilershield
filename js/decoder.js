// TxLINE numeric stat decoder.
//
// TxLINE encodes cumulative match stats as `periodPrefix + baseKey`:
//   baseKey 1–8 → participant totals (1 = P1 goals, 2 = P2 goals,
//                 3 = P1 yellow cards, 4 = P2 yellow cards,
//                 5 = P1 red cards,   6 = P2 red cards,
//                 7 = P1 corners,     8 = P2 corners)
//   prefix 0    → whole-game totals
//   prefix 1000 → first-half slice   (1001 = P1 H1 goals)
//   prefix 3000 → second-half slice
//   prefix 6000 → penalty-shootout slice
//
// The demo decodes these for the stream stat strip; the same decoder would
// run unchanged against the live scores stream.

const BASE_KEYS = {
  1: { participant: 1, stat: 'goals' },
  2: { participant: 2, stat: 'goals' },
  3: { participant: 1, stat: 'yellowCards' },
  4: { participant: 2, stat: 'yellowCards' },
  5: { participant: 1, stat: 'redCards' },
  6: { participant: 2, stat: 'redCards' },
  7: { participant: 1, stat: 'corners' },
  8: { participant: 2, stat: 'corners' },
};

const PERIODS = { 0: 'game', 1000: 'h1', 3000: 'h2', 6000: 'shootout' };

export function decodeStatKey(key) {
  const k = Number(key);
  const prefix = Math.floor(k / 1000) * 1000;
  const base = k - prefix;
  const baseInfo = BASE_KEYS[base];
  const period = PERIODS[prefix];
  if (!baseInfo || !period) return null;
  return { ...baseInfo, period };
}

// Fold a message's stats block into an accumulating {game: {...}, h1: {...}} view.
export function applyStats(acc, stats) {
  if (!stats) return acc;
  const next = structuredClone(acc);
  for (const [key, value] of Object.entries(stats)) {
    const decoded = decodeStatKey(key);
    if (!decoded) continue;
    const bucket = (next[decoded.period] ??= {});
    const slot = (bucket[`p${decoded.participant}`] ??= {});
    slot[decoded.stat] = value;
  }
  return next;
}

// TxLINE StatusId phase codes, per the soccer-feed docs: NS(1), H1(2),
// HT(3), H2(4), F(5).
export const STATUS_PHASES = {
  1: 'Pre-match',
  2: 'First half',
  3: 'Half-time',
  4: 'Second half',
  5: 'Full-time',
};
