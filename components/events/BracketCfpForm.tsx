"use client";

import { useEffect, useMemo, useState } from "react";
import { getErrorMessage } from "@/lib/error";
import {
  CFP_GAMES,
  CFP_ROUND_LABEL,
  CFP_ROUND_POINTS,
  participants,
  prunePicks,
  type CfpBracketPayload,
  type CfpConfig,
  type CfpRound,
  type CfpTeam,
} from "@/lib/events/cfpBracket";

type Props = {
  slug: string;
  config: CfpConfig;
  existing?: CfpBracketPayload | null;
  locked?: boolean;
};

const ROUNDS: CfpRound[] = ["r1", "qf", "sf", "final"];

function formatKickoff(iso?: string) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function BracketCfpForm({ slug, config, existing, locked }: Props) {
  const teams = useMemo(() => config.teams ?? [], [config.teams]);
  const teamById = useMemo(() => {
    const map = new Map<string, CfpTeam>();
    for (const t of teams) map.set(t.id, t);
    return map;
  }, [teams]);

  const [picks, setPicks] = useState<Record<string, string>>(existing?.picks ?? {});
  const [tiebreaker, setTiebreaker] = useState<number>(existing?.tiebreaker_total_points ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (existing) {
      setPicks(existing.picks ?? {});
      setTiebreaker(existing.tiebreaker_total_points ?? 0);
    }
  }, [existing]);

  const results = config.results ?? {};
  const pickedCount = CFP_GAMES.filter((g) => picks[g.id]).length;
  const champion = picks.FINAL ? teamById.get(picks.FINAL) : undefined;

  function choose(gameId: string, teamId: string) {
    if (locked) return;
    setSaved(false);
    setPicks((prev) => prunePicks({ ...prev, [gameId]: teamId }, teams));
  }

  async function submit() {
    if (locked) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const payload: CfpBracketPayload = { picks, tiebreaker_total_points: tiebreaker };
      const res = await fetch(`/api/events/${slug}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Save failed (${res.status})`);
      }
      setSaved(true);
    } catch (err) {
      setError(getErrorMessage(err, "Save failed"));
    } finally {
      setSaving(false);
    }
  }

  if (teams.length !== 12) {
    return (
      <div className="rounded-[1.5rem] border border-border/20 bg-surface/35 p-6 text-sm text-muted">
        The bracket teams haven&apos;t been set yet. Check back soon.
      </div>
    );
  }

  function TeamButton({ gameId, teamId }: { gameId: string; teamId: string | null }) {
    if (!teamId) {
      return (
        <div className="flex-1 rounded-lg border border-dashed border-border/30 px-3 py-2 text-xs text-muted">
          Pick earlier round
        </div>
      );
    }
    const team = teamById.get(teamId);
    const selected = picks[gameId] === teamId;
    const actual = results[gameId];
    const resultTone = actual
      ? actual === teamId
        ? "ring-1 ring-emerald-500/60"
        : "opacity-60"
      : "";
    return (
      <button
        type="button"
        disabled={locked}
        onClick={() => choose(gameId, teamId)}
        className={`flex flex-1 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${resultTone} ${
          selected
            ? "border-accent bg-accent/20 font-semibold text-text"
            : "border-border/25 bg-surface/60 text-text hover:bg-surface/80"
        } disabled:cursor-default`}
      >
        <span className="w-5 text-right text-[11px] tabular-nums text-muted">{team?.seed}</span>
        <span className="truncate">{team?.name ?? teamId}</span>
        {selected ? <span className="ml-auto text-xs text-accent">✓</span> : null}
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="soft-card rounded-[1.5rem] border border-border/20 bg-surface/35 p-4 text-xs text-muted">
        Pick every game. Points per correct pick: First Round {CFP_ROUND_POINTS.r1} · Quarterfinals{" "}
        {CFP_ROUND_POINTS.qf} · Semifinals {CFP_ROUND_POINTS.sf} · Title {CFP_ROUND_POINTS.final}. No
        re-seeding. Tiebreaker: combined points in the title game.
      </div>

      {ROUNDS.map((round) => (
        <section
          key={round}
          className="soft-card rounded-[1.5rem] border border-border/20 bg-surface/35 p-4"
        >
          <div className="mb-2 flex items-baseline justify-between">
            <div className="text-[11px] uppercase tracking-[0.28em] text-muted">
              {CFP_ROUND_LABEL[round]}
            </div>
            <div className="text-[11px] text-muted">{CFP_ROUND_POINTS[round]} pts each</div>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {CFP_GAMES.filter((g) => g.round === round).map((game) => {
              const [a, b] = participants(game, teams, picks);
              const meta = config.games?.[game.id];
              const kickoff = formatKickoff(meta?.kickoff);
              return (
                <div key={game.id} className="rounded-xl border border-border/20 bg-surface/40 p-2">
                  <div className="mb-1.5 flex justify-between gap-2 text-[10px] uppercase tracking-[0.16em] text-muted">
                    <span className="truncate">{meta?.label ?? game.id}</span>
                    {kickoff ? <span className="shrink-0">{kickoff}</span> : null}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <TeamButton gameId={game.id} teamId={a} />
                    <TeamButton gameId={game.id} teamId={b} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <section className="soft-card rounded-[1.5rem] border border-border/20 bg-surface/35 p-4">
        <div className="text-sm text-text">
          Champion:{" "}
          <span className="font-semibold text-info">{champion ? champion.name : "—"}</span>
        </div>
        <label className="mt-3 flex flex-col text-xs text-muted">
          <span className="mb-1 uppercase tracking-[0.18em]">
            Tiebreaker · combined points in the title game
          </span>
          <input
            disabled={locked}
            type="number"
            min={0}
            inputMode="numeric"
            value={tiebreaker || ""}
            onChange={(e) => {
              setSaved(false);
              setTiebreaker(Number(e.target.value) || 0);
            }}
            className="glass-input max-w-[10rem] rounded-lg px-2 py-1.5 text-sm"
          />
        </label>
      </section>

      {error ? (
        <div className="rounded-md border border-danger/40 bg-danger/10 p-2 text-xs text-danger">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div className="rounded-md border border-info/40 bg-info/10 p-2 text-xs text-info">Saved.</div>
      ) : null}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={saving || locked || pickedCount < CFP_GAMES.length || tiebreaker <= 0}
          className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {locked ? "Bracket locked" : saving ? "Saving…" : "Save bracket"}
        </button>
        <span className="text-xs text-muted">
          {pickedCount}/{CFP_GAMES.length} games picked
        </span>
      </div>
    </div>
  );
}
