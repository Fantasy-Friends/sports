"use client";

import { useEffect, useMemo, useState } from "react";
import { getErrorMessage } from "@/lib/error";
import {
  CFP_GAMES,
  CFP_ROUND_LABEL,
  type CfpBracketPayload,
  type CfpConfig,
  type CfpTeam,
} from "@/lib/events/cfpBracket";

type Member = { entrant_id: string; display_name: string };
type EntryRow = { entrant_id: string; payload: CfpBracketPayload | null };

export default function BracketCfpPicksGrid({
  slug,
  config,
  members,
}: {
  slug: string;
  config: CfpConfig;
  members: Member[];
}) {
  const [entries, setEntries] = useState<EntryRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/events/${slug}/entries`, { cache: "no-store" });
        if (!res.ok) throw new Error(`Failed (${res.status})`);
        const body = await res.json();
        if (!cancelled) setEntries((body.entries ?? []) as EntryRow[]);
      } catch (err) {
        if (!cancelled) setError(getErrorMessage(err, "Failed to load picks"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const teamById = useMemo(() => {
    const map = new Map<string, CfpTeam>();
    for (const t of config.teams ?? []) map.set(t.id, t);
    return map;
  }, [config.teams]);

  const nameById = new Map(members.map((m) => [m.entrant_id, m.display_name]));
  const visible = entries
    .filter((e) => e.payload)
    .sort((a, b) =>
      (nameById.get(a.entrant_id) ?? "").localeCompare(nameById.get(b.entrant_id) ?? ""),
    );
  const results = config.results ?? {};

  return (
    <div className="soft-card rounded-[1.5rem] border border-border/20 bg-surface/35 p-5">
      <div className="mb-3 text-[11px] uppercase tracking-[0.28em] text-muted">Everyone&apos;s picks</div>
      {loading ? (
        <div className="text-sm text-muted">Loading…</div>
      ) : error ? (
        <div className="text-sm text-danger">{error}</div>
      ) : visible.length === 0 ? (
        <div className="text-sm text-muted">Picks are hidden until brackets lock.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-[0.18em] text-muted">
                <th className="px-2 py-2 font-medium">Game</th>
                <th className="px-2 py-2 font-medium">Result</th>
                {visible.map((e) => (
                  <th key={e.entrant_id} className="px-2 py-2 font-medium">
                    {nameById.get(e.entrant_id) ?? e.entrant_id.slice(0, 6)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CFP_GAMES.map((game) => {
                const actual = results[game.id];
                return (
                  <tr key={game.id} className="border-t border-border/15 text-text">
                    <td className="whitespace-nowrap px-2 py-1.5 text-muted">
                      {config.games?.[game.id]?.label ?? `${CFP_ROUND_LABEL[game.round]} ${game.id}`}
                    </td>
                    <td className="px-2 py-1.5 font-semibold">
                      {actual ? teamById.get(actual)?.abbr ?? actual : "—"}
                    </td>
                    {visible.map((e) => {
                      const pick = e.payload?.picks?.[game.id];
                      const tone = !actual
                        ? ""
                        : pick === actual
                          ? "text-emerald-600 font-semibold"
                          : "text-danger line-through";
                      return (
                        <td key={e.entrant_id} className={`px-2 py-1.5 ${tone}`}>
                          {pick ? teamById.get(pick)?.abbr ?? pick : "—"}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              <tr className="border-t border-border/15 text-muted">
                <td className="px-2 py-1.5">Title total (TB)</td>
                <td className="px-2 py-1.5">{config.championship_total_points ?? "—"}</td>
                {visible.map((e) => (
                  <td key={e.entrant_id} className="px-2 py-1.5 tabular-nums">
                    {e.payload?.tiebreaker_total_points ?? "—"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
