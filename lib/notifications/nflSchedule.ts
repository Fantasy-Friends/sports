import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { currentNflSeason, fetchNflWeek, upcomingNflWeek, type NflGame } from "@/lib/nfl";
import { fetchSeasonPicks, scoreWeek, seasonDisplayNames } from "@/lib/nflPickem";
import { getBaseUrl, sendNotification } from "./send";
import { renderNflWeekResults } from "./templates";
import { pushNflPickReminder, pushNflWeekResults } from "./pushTemplates";

// NFL Pick'em notifications, driven by /api/cron/notify (every 5 min).
//
//   1. 30 min before each game day's first kickoff → reminder to anyone with
//      an unpicked game THAT day. One slot per calendar day (Chicago), so
//      Thursday, a Christmas-Friday or Saturday slate, Sunday and Monday each
//      get their own reminder. (It used to be Thursday + "Sat/Sun" only:
//      Friday/Wednesday games got nothing, and a week with Saturday games got
//      one reminder on Saturday and none before Sunday's slate.)
//   2. Once every game of the week is final   → weekly winner + top 3 to all
//      (in practice: right after Monday Night Football ends)
//
// "Anyone" = entrants who have made at least one pick this season, so people
// who don't play Pick'em never get pinged. Each notification is claimed once
// in notification_dedupe, so overlapping cron runs can't double-send.

const REMINDER_LEAD_MS = 30 * 60_000;
// The cron runs every 5 min; open the window 1 min early so a run that lands
// exactly on kickoff-30 fires on time instead of at kickoff-25.
const REMINDER_WINDOW_OPEN_MS = REMINDER_LEAD_MS + 60_000;
// Only announce a week's results within this long of its last kickoff, so a
// first deploy (or a long outage) doesn't announce weeks that ended days ago.
const RESULTS_MAX_AGE_MS = 18 * 60 * 60_000;

export type ReminderSlot = {
  /** Chicago calendar date of the slate, e.g. "2026-12-25" — the dedupe key. */
  slot: string;
  label: string;
  kickoffMs: number;
  games: NflGame[];
};

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function chicagoDow(ms: number): number {
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(
    new Date(ms),
  );
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd);
}

// "2026-12-25" in Chicago time — en-CA formats dates as YYYY-MM-DD.
function chicagoDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(ms));
}

/** One reminder slot per game day, earliest first. */
export function reminderSlots(games: NflGame[]): ReminderSlot[] {
  const byDay = new Map<string, Array<{ g: NflGame; ms: number }>>();
  for (const g of games) {
    const ms = new Date(g.kickoff).getTime();
    if (!Number.isFinite(ms)) continue;
    const day = chicagoDate(ms);
    const list = byDay.get(day) ?? [];
    list.push({ g, ms });
    byDay.set(day, list);
  }

  const slots: ReminderSlot[] = [];
  for (const [day, list] of byDay) {
    const kickoffMs = Math.min(...list.map((x) => x.ms));
    const dow = chicagoDow(kickoffMs);
    const label =
      list.length === 1 && dow === 4
        ? "TNF"
        : list.length === 1 && dow === 1
          ? "MNF"
          : `${DAY_NAMES[dow]}'s ${list.length === 1 ? "game" : "games"}`;
    slots.push({ slot: day, label, kickoffMs, games: list.map((x) => x.g) });
  }
  return slots.sort((a, b) => a.kickoffMs - b.kickoffMs);
}

export function isReminderDue(slot: ReminderSlot, nowMs: number) {
  return nowMs >= slot.kickoffMs - REMINDER_WINDOW_OPEN_MS && nowMs < slot.kickoffMs;
}

export function isWeekFinalAndFresh(games: NflGame[], nowMs: number) {
  if (games.length === 0 || !games.every((g) => g.state === "post")) return false;
  const lastKick = Math.max(...games.map((g) => new Date(g.kickoff).getTime()));
  return nowMs - lastKick <= RESULTS_MAX_AGE_MS;
}

async function claim(key: string, dryRun: boolean) {
  if (dryRun) {
    const { data } = await supabaseAdmin
      .from("notification_dedupe")
      .select("dedupe_key")
      .eq("dedupe_key", key)
      .maybeSingle();
    return !data;
  }
  const { error } = await supabaseAdmin.from("notification_dedupe").insert({ dedupe_key: key });
  return !error; // duplicate key → someone already sent it
}

export type NflRunReport = {
  week: number;
  reminders: Array<{ slot: string; recipients: string[]; sent: boolean }>;
  results: Array<{ week: number; top: Array<{ display_name: string; total: number }>; recipients: number; sent: boolean }>;
};

export async function runNflNotifications(opts: { now?: Date; dryRun?: boolean } = {}): Promise<NflRunReport> {
  const now = opts.now ?? new Date();
  const nowMs = now.getTime();
  const dryRun = opts.dryRun ?? false;
  const season = currentNflSeason(now);
  const week = upcomingNflWeek(now, season);
  const report: NflRunReport = { week, reminders: [], results: [] };

  const [schedule, picks, names] = await Promise.all([
    fetchNflWeek(week, season),
    fetchSeasonPicks(season),
    seasonDisplayNames(),
  ]);
  const participants = [...new Set(picks.map((p) => p.entrant_id))];

  // ── Pick reminders ────────────────────────────────────────────────────────
  for (const slot of reminderSlots(schedule.games)) {
    if (!isReminderDue(slot, nowMs)) continue;
    const key = `nfl_remind:${season}:${week}:${slot.slot}`;
    if (!(await claim(key, dryRun))) continue;

    const slotGameIds = new Set(slot.games.filter((g) => !g.locked).map((g) => g.game_id));
    const recipients: string[] = [];
    for (const entrantId of participants) {
      const picked = new Set(
        picks.filter((p) => p.week === week && p.entrant_id === entrantId).map((p) => p.game_id),
      );
      const missing = slot.games.filter((g) => slotGameIds.has(g.game_id) && !picked.has(g.game_id));
      if (missing.length === 0) continue;
      recipients.push(names.get(entrantId) ?? entrantId);
      if (dryRun) continue;
      await sendNotification({
        entrantId,
        kind: "nfl_pick_reminder",
        push: pushNflPickReminder({
          week,
          slot: slot.slot,
          slotLabel: slot.label,
          unpicked: missing.length,
          matchup: missing.length === 1 ? `${missing[0].away.abbr} @ ${missing[0].home.abbr}` : undefined,
        }),
      }).catch((err) => console.warn("[nfl] reminder failed:", entrantId, err));
    }
    report.reminders.push({ slot: slot.slot, recipients, sent: !dryRun });
  }

  // ── Weekly results ────────────────────────────────────────────────────────
  // Check this week and last week: on Tuesday the week pointer has already
  // rolled forward, but Monday night's results may still be pending.
  for (const w of [week, week - 1]) {
    if (w < 1) continue;
    const sched = w === week ? schedule : await fetchNflWeek(w, season);
    if (!isWeekFinalAndFresh(sched.games, nowMs)) continue;
    const weekPicks = picks.filter((p) => p.week === w);
    if (weekPicks.length === 0) continue;
    if (!(await claim(`nfl_results:${season}:${w}`, dryRun))) continue;

    const standings = scoreWeek(sched.games, weekPicks, names);
    const top = standings.slice(0, 3).map((s) => ({ display_name: s.display_name, total: s.total }));
    // Everyone who plays Pick'em this season hears who won, even if they
    // sat this week out.
    const recipients = participants;

    if (!dryRun) {
      const email = renderNflWeekResults(w, top, getBaseUrl());
      const push = pushNflWeekResults(w, top);
      await Promise.allSettled(
        recipients.map((entrantId) =>
          sendNotification({ entrantId, kind: "nfl_week_results", email, push }),
        ),
      );
    }
    report.results.push({ week: w, top, recipients: recipients.length, sent: !dryRun });
  }

  return report;
}
