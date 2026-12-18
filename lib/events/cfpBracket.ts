import type { EventRow } from "./types";

// College Football Playoff — 12-team bracket, no re-seeding.
//
// The bracket shape is fixed by the CFP format (seeds 1-4 get byes; 5v12,
// 6v11, 7v10, 8v9 on campus; quarterfinal pairings are 1 v 8/9, 2 v 7/10,
// 3 v 6/11, 4 v 5/12; semis are 1/8/9/4/5/12 and 2/7/10/3/6/11). The teams,
// game labels/kickoffs and results live in events.config so the commissioner
// can update them in Supabase without a deploy:
//
// config = {
//   teams:   [{ seed: 1, id: "georgia", name: "Georgia", abbr: "UGA" }, ...12],
//   games:   { "R1-8v9": { label: "...", kickoff: "2026-12-19T01:00:00Z" }, ... }  (display only)
//   results: { "R1-8v9": "indiana", ... }          // game id -> winning team id
//   championship_total_points: 52                  // tiebreaker, after the title game
// }

export type CfpRound = "r1" | "qf" | "sf" | "final";

export type CfpTeam = { seed: number; id: string; name: string; abbr: string };

export type CfpSlot = { seed: number } | { winnerOf: string };

export type CfpGame = {
  id: string;
  round: CfpRound;
  top: CfpSlot;
  bottom: CfpSlot;
};

export const CFP_GAMES: CfpGame[] = [
  { id: "R1-8v9", round: "r1", top: { seed: 8 }, bottom: { seed: 9 } },
  { id: "R1-5v12", round: "r1", top: { seed: 5 }, bottom: { seed: 12 } },
  { id: "R1-6v11", round: "r1", top: { seed: 6 }, bottom: { seed: 11 } },
  { id: "R1-7v10", round: "r1", top: { seed: 7 }, bottom: { seed: 10 } },
  { id: "QF-1", round: "qf", top: { seed: 1 }, bottom: { winnerOf: "R1-8v9" } },
  { id: "QF-4", round: "qf", top: { seed: 4 }, bottom: { winnerOf: "R1-5v12" } },
  { id: "QF-3", round: "qf", top: { seed: 3 }, bottom: { winnerOf: "R1-6v11" } },
  { id: "QF-2", round: "qf", top: { seed: 2 }, bottom: { winnerOf: "R1-7v10" } },
  { id: "SF-1", round: "sf", top: { winnerOf: "QF-1" }, bottom: { winnerOf: "QF-4" } },
  { id: "SF-2", round: "sf", top: { winnerOf: "QF-2" }, bottom: { winnerOf: "QF-3" } },
  { id: "FINAL", round: "final", top: { winnerOf: "SF-1" }, bottom: { winnerOf: "SF-2" } },
];

export const CFP_ROUND_POINTS: Record<CfpRound, number> = {
  r1: 2,
  qf: 4,
  sf: 7,
  final: 12,
};

export const CFP_ROUND_LABEL: Record<CfpRound, string> = {
  r1: "First Round",
  qf: "Quarterfinals",
  sf: "Semifinals",
  final: "National Championship",
};

export type CfpBracketPayload = {
  picks: Record<string, string>; // game id -> team id
  tiebreaker_total_points: number; // combined points in the title game
};

export type CfpConfig = {
  teams?: CfpTeam[];
  games?: Record<string, { label?: string; kickoff?: string }>;
  results?: Record<string, string>;
  championship_total_points?: number | null;
};

export function readCfpConfig(event: Pick<EventRow, "config">): CfpConfig {
  return (event.config ?? {}) as CfpConfig;
}

function teamIdForSeed(teams: CfpTeam[], seed: number): string | null {
  return teams.find((t) => t.seed === seed)?.id ?? null;
}

// The two teams that would meet in `game` given a set of winners (either a
// user's picks or the actual results). Unknown slots come back null.
export function participants(
  game: CfpGame,
  teams: CfpTeam[],
  winners: Record<string, string | undefined>,
): [string | null, string | null] {
  const resolve = (slot: CfpSlot) =>
    "seed" in slot ? teamIdForSeed(teams, slot.seed) : winners[slot.winnerOf] || null;
  return [resolve(game.top), resolve(game.bottom)];
}

// Drop any pick that is no longer reachable (e.g. user changed an earlier
// round). Games are ordered so feeders always come first.
export function prunePicks(
  picks: Record<string, string>,
  teams: CfpTeam[],
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const game of CFP_GAMES) {
    const pick = picks[game.id];
    if (!pick) continue;
    const [a, b] = participants(game, teams, next);
    if (pick === a || pick === b) next[game.id] = pick;
  }
  return next;
}

export function scoreCfpBracket(payload: CfpBracketPayload, results: Record<string, string>) {
  let points = 0;
  let correct = 0;
  for (const game of CFP_GAMES) {
    const actual = results[game.id];
    if (!actual) continue;
    if (payload.picks?.[game.id] === actual) {
      points += CFP_ROUND_POINTS[game.round];
      correct += 1;
    }
  }
  return { points, correct };
}
