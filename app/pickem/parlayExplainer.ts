// The ⓘ on a settled parlay at "Meet me at the counter": a game-by-game
// verdict on whether the picks were smart or dumb, in the voice of the
// coworker who explains things you didn't ask about — short, smug, never
// wrong about the math.
//
// Every line is built from what actually happened: the final score, the
// margin, overtime, the picked team's pregame odds and (on a loss) its
// record. Two tickets only read alike if their games did. The parlay math
// follows lib/nflPickem.ts scoreWeek, and the quoted "any loss: -X" is the
// copy the parlay builder really shows — change both together.

type Outcome = "win" | "loss" | "push";

export type ExplainLeg = {
  game: string;
  team: string;
  outcome: Outcome;
  // All optional: an older payload, or a game ESPN couldn't fill in, still
  // explains — lines that need a missing fact are skipped, never guessed.
  stake?: number;
  decimal?: number;
  opp?: string;
  pf?: number | null;
  pa?: number | null;
  ot?: boolean;
  record?: string | null;
  win_prob?: number | null;
  spread?: number | null;
};

export type ExplainParlay = {
  legs: ExplainLeg[];
  stake: number;
  combined: number;
  status: "won" | "busted";
  points: number;
};

export type ParlayExplanation = { title: string; lines: string[] };

type Role = "lock" | "favorite" | "tossup" | "underdog" | "longshot";

const MINUS = "−";

function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `${MINUS}${Math.abs(n)}`;
  return "0";
}

function x(d: number): string {
  return `${d.toFixed(2)}x`;
}

function word(n: number): string {
  return ["zero", "one", "two", "three"][n] ?? String(n);
}

// "a 62%" / "an 81%" — the article follows how the number is said aloud.
function aPct(p: number): string {
  const an = p === 8 || p === 11 || p === 18 || (p >= 80 && p <= 89);
  return `${an ? "an" : "a"} ${p}%`;
}

// The picked team's pregame chance: the vig-removed line when the game
// still carries one, else what the bet's own snapshotted odds imply.
function probOf(l: ExplainLeg): number | null {
  if (typeof l.win_prob === "number") return l.win_prob;
  if (typeof l.decimal === "number" && l.decimal > 1) return Math.round(100 / l.decimal);
  return null;
}

function roleOf(p: number): Role {
  if (p >= 75) return "lock";
  if (p >= 58) return "favorite";
  if (p > 42) return "tossup";
  if (p > 25) return "underdog";
  return "longshot";
}

const isFav = (r: Role | null) => r === "lock" || r === "favorite";
const isDog = (r: Role | null) => r === "underdog" || r === "longshot";

// "3-9" with 2+ more losses than wins: bad enough to mention.
function badRecord(rec: string | null | undefined): boolean {
  const m = /^(\d+)-(\d+)/.exec(rec ?? "");
  return !!m && Number(m[2]) >= Number(m[1]) + 2;
}

// Stable per ticket so a slip reads the same on every board refresh.
function seedFor(name: string, t: ExplainParlay): number {
  const key = `${name}|${t.legs.map((l) => l.team).join(",")}|${t.stake}`;
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h);
}

// Every situation has a few phrasings. `used` counts how many legs of this
// ticket already landed in each bucket, so two longshots that both lost don't
// get the same line — the second one rotates to the next phrasing.
function legLine(l: ExplainLeg, seed: number, used: Map<string, number>): string {
  const say = (bucket: string, opts: string[]) => {
    const k = used.get(bucket) ?? 0;
    used.set(bucket, k + 1);
    return opts[(seed + k) % opts.length];
  };
  const p = probOf(l);
  const role = p === null ? null : roleOf(p);
  const scored = typeof l.pf === "number" && typeof l.pa === "number";
  const margin = scored ? (l.pf as number) - (l.pa as number) : null;
  const gap = margin === null ? null : Math.abs(margin);
  const size =
    gap === null ? null : gap <= 3 ? "close" : gap <= 8 ? "one-score" : gap <= 16 ? "comfortable" : "blowout";
  const tight = size === "close" || !!l.ot;
  const beaten = size === "comfortable" || size === "blowout";
  const opp = l.opp && l.opp !== "?" ? l.opp : null;
  const ot = l.ot ? " in OT" : "";

  const what =
    l.outcome === "push"
      ? `${l.team} · tied${opp ? ` ${opp}` : ""}${scored ? ` ${l.pf}–${l.pa}` : ""}`
      : l.outcome === "win"
        ? `${l.team} ✓ ${opp ? `beat ${opp}` : "won"}${scored ? ` ${l.pf}–${l.pa}` : ""}${ot}`
        : `${l.team} ✗ lost${scored ? ` ${l.pf}–${l.pa}` : ""}${opp ? ` to ${opp}` : ""}${ot}`;
  const odds =
    p === null
      ? ""
      : role === "tossup"
        ? ` in a coin flip (${p}%)`
        : isFav(role)
          ? ` as ${aPct(p)} favorite`
          : ` as ${aPct(p)} underdog`;

  let verdict: string;
  if (l.outcome === "push") {
    verdict = say("push", [
      "Sat out at 1.00x. Neither smart nor dumb. Just absent.",
      "A tie. It showed up, did nothing, and still got paid 1.00x.",
      "Tied, so it's out at 1.00x. The leg equivalent of a reply-all.",
    ]);
  } else if (l.outcome === "win") {
    if (role === "longshot") {
      verdict = say("win-longshot", [
        "That's not analysis. That's a lottery ticket you'll bring up until March.",
        "A longshot came in. You'll be chasing that feeling for years.",
        "Pure luck, and you're going to call it a read.",
      ]);
    } else if (role === "underdog") {
      verdict = say("win-dog", [
        "Took the dog and it won outright. Genuinely smart. Savor it.",
        "Underdog, outright. I hate that this was smart.",
        "Called the upset. That's the one pick here worth bragging about.",
      ]);
    } else if (role === "tossup") {
      verdict = say("win-tossup", [
        "You called a coin flip. Don't call it research.",
        "Fifty-fifty, and you got the fifty. Congrats on the coin.",
        "A toss-up that broke your way. Skill wasn't involved.",
      ]);
    } else if (isFav(role) && tight) {
      verdict = say("win-fav-tight", [
        "Right answer, terrible process. That was a coin flip by the fourth quarter.",
        "Survived. Don't confuse surviving with being smart.",
        "Won, technically. Your heart rate says otherwise.",
      ]);
    } else if (
      isFav(role) &&
      typeof l.spread === "number" &&
      l.spread < 0 &&
      margin !== null &&
      margin + l.spread < 0
    ) {
      const line = Math.abs(l.spread);
      verdict = say("win-fav-nocover", [
        `Won, but didn't cover ${line}. Vegas would've taken your money on this one.`,
        `Supposed to win by ${line}, won by ${gap}. Right side, wrong reasons.`,
      ]);
    } else if (role === "lock") {
      verdict = say("win-lock", [
        `Correct, the way "the sun will rise" is correct. Full credit, zero insight.`,
        "You picked the team everyone picked. Groundbreaking.",
        "The chalk did chalk things. You were there for it.",
      ]);
    } else if (role === "favorite") {
      verdict = say("win-fav", [
        "Smart. Not brave, but smart.",
        "The sensible pick. Nobody's writing songs about it.",
        "Did the homework, got the grade. Fine.",
      ]);
    } else {
      verdict = size === null ? "I'll allow it." : size === "blowout" ? "Never in doubt." : tight ? "Barely." : "Took care of business.";
    }
  } else {
    if (role === "lock") {
      verdict =
        beaten
          ? say("loss-lock-blowout", [
              "Not unlucky. Bad. The heavy favorite got run off the field.",
              `The sure thing lost by ${gap}. Nothing about that was sure.`,
              "That wasn't variance. That was the better team, and it wasn't yours.",
            ])
          : say("loss-lock", [
              "The safe pick wasn't. Defensible, and still wrong.",
              "Not a dumb pick. Just the kind of unlucky that only happens in your parlays.",
              "The lock came unlocked. Happens. Costs you anyway.",
            ]);
    } else if (role === "favorite") {
      verdict =
        beaten
          ? say("loss-fav-blowout", [
              "The line said yes. The tape said no. You didn't watch the tape.",
              "Favored, then flattened. You bought the reputation, not the team.",
              `Lost by ${gap} as the favorite. That's not a bad beat. That's a beating.`,
            ])
          : say("loss-fav", [
              "Defensible pick, indefensible result.",
              "Close enough to complain about. Not close enough to count.",
              "Right idea, wrong Sunday.",
            ]);
    } else if (role === "tossup") {
      verdict = say("loss-tossup", [
        "A coin flip that landed tails. Putting a coin flip in a parlay is the dumb part.",
        "Fifty-fifty, and you got the other fifty. Why was this in a parlay?",
      ]);
    } else if (role === "underdog") {
      verdict =
        tight || size === "one-score"
          ? say("loss-dog-close", [
              "Brave. Close. Wrong.",
              `Almost pulled the upset. "Almost" pays nothing.`,
              "Hung around long enough to give you hope. That was the cruel part.",
            ])
          : say("loss-dog", [
              "Took the dog and they played like one. That was always the likeliest outcome.",
              "The underdog stayed an underdog. Shocking.",
            ]);
    } else if (role === "longshot") {
      verdict = say("loss-longshot", [
        "You didn't pick a team. You picked a reason to lose.",
        "A longshot in a parlay is a parlay with a hole in it.",
        "That leg was never coming in. You knew it. Vegas knew it.",
      ]);
    } else {
      verdict =
        size === null
          ? say("loss-unknown", ["Wrong, and that's all the scoreboard cares about.", "Missed. The details don't improve it."])
          : beaten
            ? "Never close. Never smart."
            : "Close, which counts for nothing here.";
    }
    if (badRecord(l.record)) verdict += ` You trusted a ${l.record} team.`;
  }

  return `${what}${odds}. ${verdict}`;
}

export function explainParlay(t: ExplainParlay, name: string): ParlayExplanation {
  const seed = seedFor(name, t);
  const { legs, stake, points } = t;
  const n = legs.length;
  const known = legs
    .map((l) => ({ l, p: probOf(l) }))
    .filter((k): k is { l: ExplainLeg; p: number } => k.p !== null);
  const roleOfLeg = (l: ExplainLeg) => {
    const p = probOf(l);
    return p === null ? null : roleOf(p);
  };
  const lost = legs.filter((l) => l.outcome === "loss");
  const hasLegMath = legs.every((l) => typeof l.stake === "number" && typeof l.decimal === "number");

  // Price when built: every leg at its own odds. (The slip's "combined"
  // drops tied legs to 1.00 — right for the payout, wrong for "what would
  // it have paid if everything hit".)
  const fullPrice = hasLegMath ? legs.reduce((p, l) => p * (l.decimal as number), 1) : t.combined;
  const oneIn = Math.round(fullPrice);

  const used = new Map<string, number>();
  const gameLines = legs.map((l) => legLine(l, seed, used));

  if (t.status === "won") {
    const dogs = known.filter((k) => k.l.outcome === "win" && isDog(roleOf(k.p)));
    const allFavs = known.length === n && known.every((k) => isFav(roleOf(k.p)));
    const title = dogs.length > 0 ? "Smart. I hate it." : allFavs ? "Smart. Boring, but smart." : "It hit. Calm down.";
    const lines = [...gameLines];
    if (dogs.length > 0) {
      const d = dogs.reduce((a, b) => (b.p < a.p ? b : a));
      lines.push(`The ${d.l.team} leg at ${d.p}% carried this. Everything else was along for the ride.`);
    } else if (allFavs) {
      lines.push(`${word(n)[0].toUpperCase()}${word(n).slice(1)} favorites. You risked ${stake} to make ${signed(points)}. Safe, and the payout shows it.`);
    }
    const effective = legs.map((l) => (l.outcome === "push" ? 1 : (l.decimal ?? 1)));
    lines.push(
      hasLegMath
        ? `${stake} × ${effective.map((d) => d.toFixed(2)).join(" × ")} = ${signed(points)}.${oneIn >= 2 ? ` A 1-in-${oneIn} shot. No, you're not "due" for another.` : ""}`
        : `${stake} × ${x(t.combined)} = ${signed(points)}.`,
    );
    return { title, lines };
  }

  // Busted.
  const lostRoles = lost.map(roleOfLeg);
  const title =
    lost.length === n && n > 1
      ? `0 for ${n}. Dumb on every level.`
      : lostRoles.some((r) => r === "tossup" || isDog(r))
        ? "Dumb, and you could've seen it coming."
        : lostRoles.length > 0 && lostRoles.every((r) => isFav(r))
          ? "Unlucky. Still dumb — it's a parlay."
          : lost.length === 1
            ? "One leg. That's all it takes."
            : `It lost ${lost.length === 2 ? "twice" : `${word(lost.length)} times`}.`;

  const lines = [...gameLines];

  // How the ticket was built: did the risky leg sink it, or the safe one?
  // Tied legs neither hit nor missed, so they're left out of this read.
  const decided = known.filter((k) => k.l.outcome !== "push");
  if (decided.length >= 2 && lost.length < n) {
    const weakest = decided.reduce((a, b) => (b.p < a.p ? b : a));
    if (weakest.l.outcome === "loss") {
      lines.push(
        weakest.p < 50
          ? `Weakest link: ${weakest.l.team} at ${weakest.p}%. It did exactly what ${weakest.p}% does.`
          : `Weakest link: ${weakest.l.team} at ${weakest.p}%. Even your shakiest leg was favored, and it still found a way.`,
      );
    } else {
      const killers = decided.filter((k) => k.l.outcome === "loss");
      if (killers.length > 0) {
        const k = killers.reduce((a, b) => (b.p > a.p ? b : a));
        lines.push(
          `Your riskiest leg (${weakest.l.team}, ${weakest.p}%) actually hit. It died on ${k.l.team} at ${k.p}% instead. That's the parlay tax.`,
        );
      }
    }
  }

  lines.push(
    oneIn >= 2
      ? `${signed(points)} on a ticket that would've paid ${signed(Math.round(stake * fullPrice))} (about 1 in ${oneIn}). The slip said "any loss: -${stake}" before you placed it.`
      : `${signed(points)}. The slip said "any loss: -${stake}" before you placed it.`,
  );

  if (hasLegMath) {
    const plainAlt = legs.reduce((s, l) => s + (l.outcome === "win" ? (l.stake as number) : 0), 0);
    if (plainAlt > points) {
      lines.push(`As plain picks: ${signed(plainAlt)}. The boomer beat you by ${plainAlt - points}.`);
    }
  }

  return { title, lines };
}
