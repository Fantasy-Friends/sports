import { awardPointsFromScores } from "@/lib/scoring/awardPoints";
import type { EventEntry, EventTypeHandler, FinishRanking } from "./types";
import {
  CFP_GAMES,
  prunePicks,
  readCfpConfig,
  scoreCfpBracket,
  type CfpBracketPayload,
} from "./cfpBracket";

// Server-side handler. Pure bracket shape/scoring lives in ./cfpBracket so
// client components can import it without pulling in the admin client.
export * from "./cfpBracket";

export const bracketCfpHandler: EventTypeHandler<CfpBracketPayload> = {
  kind: "bracket-cfp",
  label: "College Football Playoff — Full Bracket",

  validateEntry(payload, event) {
    if (!payload || typeof payload !== "object" || !payload.picks) {
      return { ok: false, reason: "picks required" };
    }
    const teams = readCfpConfig(event).teams ?? [];
    if (teams.length !== 12) return { ok: false, reason: "bracket teams not configured" };

    const pruned = prunePicks(payload.picks, teams);
    for (const game of CFP_GAMES) {
      if (!pruned[game.id]) {
        return { ok: false, reason: `pick a winner for every game (missing ${game.id})` };
      }
    }
    const tb = payload.tiebreaker_total_points;
    if (!Number.isFinite(tb) || tb <= 0) {
      return { ok: false, reason: "tiebreaker (title game total points) required" };
    }
    return { ok: true };
  },

  async computeFinishes({ event, entries }) {
    const config = readCfpConfig(event);
    const results = config.results ?? {};
    const actualTotal =
      typeof config.championship_total_points === "number" ? config.championship_total_points : null;

    const scored = entries.map((entry: EventEntry<CfpBracketPayload>) => {
      const { points } = scoreCfpBracket(entry.payload, results);
      const delta =
        actualTotal !== null
          ? Math.abs((entry.payload.tiebreaker_total_points ?? 0) - actualTotal)
          : null;
      return { entrant_id: entry.entrant_id, points, delta };
    });

    const groupSize = new Map<number, number>();
    for (const row of scored) groupSize.set(row.points, (groupSize.get(row.points) ?? 0) + 1);

    // Within a tied points group, nudge by tiebreak proximity (< 0.001) so the
    // closer guess ranks ahead without crossing integer boundaries.
    const resolved = scored.map((row) => {
      const tied = (groupSize.get(row.points) ?? 0) > 1;
      const nudge = tied && row.delta !== null ? (1 / (1 + row.delta)) * 0.001 : 0;
      return {
        entrant_id: row.entrant_id,
        raw_score: row.points + nudge,
        tie_break_notes:
          tied && row.delta !== null ? `Title game total tiebreak delta ${row.delta}` : undefined,
      };
    });

    const awarded = await awardPointsFromScores(resolved, event.tier, { invert: true });
    return awarded.map<FinishRanking>((a) => ({
      entrant_id: a.entrant_id,
      finish_rank: a.finish_rank,
      raw_score: Math.round(a.raw_score),
      base_points: a.base_points,
      awarded_points: a.awarded_points,
      tie_break_notes: a.tie_break_notes,
    }));
  },

  getEntryUI() {
    return "bracket-generic";
  },

  getLeaderboardUI() {
    return "bracket-generic";
  },
};
