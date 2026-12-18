import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getAuthenticatedEntrant } from "@/lib/draftAuth";
import AppShell from "@/components/AppShell";

export const revalidate = 0;

type EventRow = {
  event_id: string;
  slug: string;
  name: string;
  event_type: string;
  tier: 1 | 2 | 3;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  group_key: string | null;
};

const TIER_STYLE: Record<number, { border: string; label: string; chip: string }> = {
  3: { border: "border-accent/40", label: "Tier 3 · 5x", chip: "bg-accent text-white" },
  2: { border: "border-info/40", label: "Tier 2 · 2.5x", chip: "bg-info/20 text-info" },
  1: { border: "border-border/30", label: "Tier 1 · 1x", chip: "bg-surface/70 text-text" },
};

function formatRange(start: string | null, end: string | null) {
  if (!start) return "TBD";
  const s = new Date(start);
  const e = end ? new Date(end) : null;
  const sStr = s.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (!e || e.toDateString() === s.toDateString()) return sStr;
  const eStr = e.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${sStr} – ${eStr}`;
}

type CalendarEntry =
  | { kind: "event"; event: EventRow }
  | { kind: "group"; groupKey: string; events: EventRow[] };

function groupEvents(events: EventRow[]): CalendarEntry[] {
  const grouped = new Map<string, EventRow[]>();
  const singletons: EventRow[] = [];
  for (const ev of events) {
    if (ev.group_key) {
      const list = grouped.get(ev.group_key) ?? [];
      list.push(ev);
      grouped.set(ev.group_key, list);
    } else {
      singletons.push(ev);
    }
  }

  const entries: CalendarEntry[] = [];
  for (const ev of singletons) entries.push({ kind: "event", event: ev });
  for (const [groupKey, list] of grouped.entries()) {
    entries.push({ kind: "group", groupKey, events: list });
  }
  entries.sort((a, b) => {
    const aStart = a.kind === "event" ? a.event.starts_at : a.events[0]?.starts_at;
    const bStart = b.kind === "event" ? b.event.starts_at : b.events[0]?.starts_at;
    if (!aStart) return 1;
    if (!bStart) return -1;
    return aStart.localeCompare(bStart);
  });
  return entries;
}

export default async function CalendarPage() {
  const session = await getAuthenticatedEntrant();
  if (!session) redirect("/sign-in?returnTo=/calendar");

  const { data: season } = await supabaseAdmin
    .from("seasons")
    .select("season_id, year, label")
    .eq("year", 2026)
    .maybeSingle<{ season_id: string; year: number; label: string }>();

  const events: EventRow[] = season
    ? ((
        await supabaseAdmin
          .from("events")
          .select("event_id, slug, name, event_type, tier, status, starts_at, ends_at, group_key")
          .eq("season_id", season.season_id)
          .order("starts_at", { ascending: true })
      ).data ?? []) as EventRow[]
    : [];

  // Winners for past events come from event_finishes: the top-ranked finisher(s)
  // for each event (ties share the minimum finish_rank, e.g. a 2-way tie is 1.5).
  const eventIds = events.map((e) => e.event_id);
  const { data: finishes } = eventIds.length
    ? await supabaseAdmin
        .from("event_finishes")
        .select("event_id, entrant_id, finish_rank")
        .in("event_id", eventIds)
    : { data: [] as Array<{ event_id: string; entrant_id: string; finish_rank: number }> };

  const finisherEntrantIds = [...new Set((finishes ?? []).map((f) => f.entrant_id))];
  const { data: finisherEntrants } = finisherEntrantIds.length
    ? await supabaseAdmin
        .from("draft_entrants")
        .select("entrant_id, entrant_name")
        .in("entrant_id", finisherEntrantIds)
    : { data: [] as Array<{ entrant_id: string; entrant_name: string }> };

  const nameById = new Map(
    (finisherEntrants ?? []).map((e) => [e.entrant_id, e.entrant_name]),
  );

  const finishesByEvent = new Map<string, Array<{ rank: number; name: string }>>();
  for (const f of finishes ?? []) {
    const list = finishesByEvent.get(f.event_id) ?? [];
    list.push({ rank: Number(f.finish_rank), name: nameById.get(f.entrant_id) ?? "Player" });
    finishesByEvent.set(f.event_id, list);
  }

  // event_id → winner name(s). An event "has a winner" iff it has any finishes.
  const winnersByEvent = new Map<string, string[]>();
  for (const [eid, list] of finishesByEvent) {
    const min = Math.min(...list.map((x) => x.rank));
    winnersByEvent.set(eid, list.filter((x) => x.rank === min).map((x) => x.name));
  }

  // Calendar filter (view only — no rows are deleted):
  //   • the NFL weekly-picks group (this season's core) always stays,
  //   • past singletons stay only if they have a winner to show,
  //   • future singletons stay only if they're the MLB Playoffs bracket,
  //   • any event that is open for entries, locked or live always shows.
  // Everything else (empty past events, other future one-offs) is hidden.
  const MLB_PLAYOFFS_SLUG = "2026-mlb-playoffs-bracket";
  const now = Date.now();
  const isPast = (ev: EventRow) => {
    const t = new Date(ev.ends_at ?? ev.starts_at ?? "").getTime();
    return Number.isFinite(t) && t < now;
  };
  const visibleEvents = events.filter((ev) => {
    if (ev.group_key === "nfl-weekly-picks") return true;
    if (ev.status === "open-entry" || ev.status === "locked" || ev.status === "live") return true;
    if (isPast(ev)) return winnersByEvent.has(ev.event_id);
    return ev.slug === MLB_PLAYOFFS_SLUG;
  });

  const entries = groupEvents(visibleEvents);

  return (
    <AppShell
      title="Calendar"
      subtitle={`${season?.label ?? "2026 Ultimate Sports Decathlon"} · every event of the season`}
    >

      {!season ? (
        <div className="rounded-[1.5rem] border border-danger/40 bg-surface/35 p-6 text-sm text-danger">
          The 2026 season hasn&rsquo;t been set up yet. Check back shortly.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => {
            if (entry.kind === "group") {
              const first = entry.events[0];
              const last = entry.events[entry.events.length - 1];
              const style = TIER_STYLE[first.tier] ?? TIER_STYLE[1];
              const completed = entry.events.filter((e) => e.status === "final").length;
              return (
                <Link
                  key={entry.groupKey}
                  href={`/events/${first.slug}`}
                  className={`soft-card block rounded-[1.5rem] border ${style.border} bg-surface/35 p-4 transition-colors hover:bg-surface/60 sm:p-5`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] ${style.chip}`}
                    >
                      {style.label}
                    </span>
                    <span className="text-xs text-muted">
                      {completed}/{entry.events.length} done
                    </span>
                  </div>
                  <h2 className="mt-2 text-base font-semibold text-text sm:text-lg">
                    NFL Weekly Picks (Weeks 1&ndash;{entry.events.length})
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    {formatRange(first.starts_at, last.ends_at ?? last.starts_at)}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Pick 5 games ATS each week &middot; each week scores independently
                  </p>
                </Link>
              );
            }

            const ev = entry.event;
            const style = TIER_STYLE[ev.tier] ?? TIER_STYLE[1];
            const isLive = ev.status === "live";
            const isOpen = ev.status === "open-entry";
            const winners = winnersByEvent.get(ev.event_id);
            const winnerLabel = winners?.length
              ? winners.length > 1
                ? winners.join(" & ")
                : winners[0]
              : null;
            return (
              <Link
                key={ev.event_id}
                href={`/events/${ev.slug}`}
                className={[
                  "soft-card block rounded-[1.5rem] border bg-surface/35 p-4 transition-colors hover:bg-surface/60 sm:p-5",
                  style.border,
                  isLive ? "ring-1 ring-accent/50" : "",
                ].join(" ")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] ${style.chip}`}
                  >
                    {style.label}
                  </span>
                  <span
                    className={[
                      "rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em]",
                      isLive
                        ? "bg-accent text-white"
                        : isOpen
                          ? "bg-info/15 text-info"
                          : winnerLabel
                            ? "bg-[#f5c11c]/20 text-[#a9791b]"
                            : "bg-surface/70 text-muted",
                    ].join(" ")}
                  >
                    {winnerLabel ? "Final" : ev.status}
                  </span>
                </div>
                <h2 className="mt-2 text-base font-semibold text-text sm:text-lg">{ev.name}</h2>
                <p className="mt-1 text-xs text-muted">{formatRange(ev.starts_at, ev.ends_at)}</p>
                {winnerLabel ? (
                  <p className="mt-1 text-xs font-semibold text-text">
                    🏆 {winners!.length > 1 ? "Winners" : "Winner"}: {winnerLabel}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-muted">{ev.event_type}</p>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
