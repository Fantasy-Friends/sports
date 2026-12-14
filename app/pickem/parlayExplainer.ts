// The ⓘ on a settled parlay at "Meet me at the counter": a verdict stamp,
// then a call on every game — what happened, in football terms, and whether
// picking that team was smart or dumb — in the voice of the coworker who
// explains things you didn't ask about.
//
// Everything is built from the box score: final score, margin, overtime,
// shutouts, points scored, both teams' records, home/away, the pregame odds
// and the spread. Each fact is said once. Every situation has several
// phrasings, rotated per ticket so two legs in the same spot never read
// alike, and one team per ticket gets its own trash talk (teamBanter.ts).
// Parlay math follows lib/nflPickem.ts scoreWeek; the quoted
// "any loss: -X" is the parlay builder's real copy — change both together.

import { TEAM_BANTER } from "./teamBanter";

type Outcome = "win" | "loss" | "push";

export type ExplainLeg = {
  game: string; // "AWAY@HOME"
  team: string;
  outcome: Outcome;
  // All optional: an older payload, or a game ESPN couldn't fill in, still
  // explains — anything that needs a missing fact is skipped, never guessed.
  stake?: number;
  decimal?: number;
  opp?: string;
  pf?: number | null;
  pa?: number | null;
  ot?: boolean;
  record?: string | null;
  opp_record?: string | null;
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

export type Verdict = "SMART" | "DUMB" | "DUMB-ISH";

export type ParlayExplanation = { verdict: Verdict; title: string; lines: string[] };

type Role = "lock" | "favorite" | "tossup" | "underdog" | "longshot";

const MINUS = "−";

function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `${MINUS}${Math.abs(n)}`;
  return "0";
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function word(n: number): string {
  return WORDS[n] ?? String(n);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function listTeams(teams: string[]): string {
  if (teams.length <= 1) return teams[0] ?? "";
  return `${teams.slice(0, -1).join(", ")} and ${teams[teams.length - 1]}`;
}

// How a margin is said in a sports bar: "a field goal", "two scores".
function by(gap: number): string {
  if (gap === 1) return "a single point";
  if (gap === 2) return "two points";
  if (gap === 3) return "a field goal";
  if (gap <= 6) return String(gap);
  if (gap === 7) return "a touchdown";
  if (gap === 8) return "one score";
  if (gap <= 16) return "two scores";
  if (gap <= 24) return "three scores";
  return String(gap);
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

// "3-10": at least two more losses than wins — bad enough to bring up.
function bad(rec: string | null | undefined): boolean {
  const m = /^(\d+)-(\d+)/.exec(rec ?? "");
  return !!m && Number(m[2]) >= Number(m[1]) + 2;
}

type Facts = {
  l: ExplainLeg;
  p: number | null;
  role: Role | null;
  pf: number | null;
  pa: number | null;
  gap: number | null;
  total: number | null;
  home: boolean | null;
  opp: string | null;
};

function factsOf(l: ExplainLeg): Facts {
  const p = probOf(l);
  const scored = typeof l.pf === "number" && typeof l.pa === "number";
  const pf = scored ? (l.pf as number) : null;
  const pa = scored ? (l.pa as number) : null;
  const [away, homeTeam] = l.game.includes("@") ? l.game.split("@") : [null, null];
  const home = homeTeam ? l.team === homeTeam : null;
  const opp = l.opp && l.opp !== "?" ? l.opp : home === null ? null : home ? away : homeTeam;
  return {
    l,
    p,
    role: p === null ? null : roleOf(p),
    pf,
    pa,
    gap: pf !== null && pa !== null ? Math.abs(pf - pa) : null,
    total: pf !== null && pa !== null ? pf + pa : null,
    home,
    opp,
  };
}

// Phrasings rotate per ticket: the second leg to land in a bucket gets the
// next phrasing, so one slip never repeats itself.
type Say = (bucket: string, options: string[]) => string;

function makeSay(seed: number): Say {
  const used = new Map<string, number>();
  return (bucket, options) => {
    const k = used.get(bucket) ?? 0;
    used.set(bucket, k + 1);
    return options[(seed + k) % options.length];
  };
}

// The scoreboard line: "DEN ✓ 27–24 at KC (OT)."
function anchor(f: Facts): string {
  const mark = f.l.outcome === "win" ? "✓" : f.l.outcome === "loss" ? "✗" : "·";
  const score = f.pf !== null ? ` ${f.pf}–${f.pa}` : "";
  const where = f.opp ? ` ${f.home === false ? "at" : "vs"} ${f.opp}` : "";
  return `${f.l.team} ${mark}${score}${where}${f.l.ot ? " (OT)" : ""}.`;
}

// What happened, in football terms. `strong` = a notable fact (shutout, OT,
// a blowout…); a plain "won by a touchdown" is weak, and a weak leg is where
// the team trash talk goes instead.
function gameCall(f: Facts, say: Say): { text: string; strong: boolean } {
  const { l, pf, pa, gap, total } = f;
  const spread = typeof l.spread === "number" ? l.spread : null;

  if (l.outcome === "push") {
    return {
      text: say("push", [
        "A tie. In the NFL. Somebody should've just gone for two.",
        "Sixty minutes plus overtime and nobody won. Riveting.",
      ]),
      strong: true,
    };
  }
  if (pf === null || pa === null || gap === null || total === null) {
    return { text: l.outcome === "win" ? "Got the W." : "Took the L.", strong: false };
  }

  if (l.outcome === "win") {
    if (pa === 0) {
      return {
        text: say("w-shutout", [
          `A shutout. ${f.opp ?? "The other side"} never sniffed the end zone.`,
          `${f.opp ?? "They"} put up a donut. A literal zero.`,
        ]),
        strong: true,
      };
    }
    if (l.ot) {
      return {
        text: say("w-ot", [
          "Needed overtime, which is a coin flip with extra commercials.",
          "Survived overtime. Your blood pressure did not.",
        ]),
        strong: true,
      };
    }
    if (gap >= 17) {
      return {
        text: say("w-blowout", [
          `Won by ${gap}. Running clock by the fourth quarter.`,
          `A ${gap}-point beatdown. The backups got snaps.`,
          `Won by ${gap}. The broadcast cut to a better game by halftime.`,
        ]),
        strong: true,
      };
    }
    if (isFav(f.role) && spread !== null && spread < 0 && gap + spread < 0) {
      return {
        text: say("w-nocover", [
          `Won by ${by(gap)} laying ${Math.abs(spread)}. Won the game, lost the argument.`,
          `Supposed to win by ${Math.abs(spread)}, won by ${by(gap)}. Vegas would've kept your money.`,
        ]),
        strong: true,
      };
    }
    if (total >= 55) {
      return {
        text: say("w-shootout", [
          "A shootout. Defense was optional and both teams opted out.",
          `${total} combined points. Nobody tackled anybody.`,
        ]),
        strong: true,
      };
    }
    if (gap <= 3) {
      return {
        text: say("w-close", [
          `Won by ${by(gap)}. Somebody's kicker earned a fruit basket.`,
          `By ${by(gap)}. One bad snap from disaster.`,
        ]),
        strong: true,
      };
    }
    if (total <= 27) {
      return {
        text: say("w-rockfight", [
          "A rock fight that set the sport back a decade. Still counts.",
          "Won an ugly one. Field position, punts, misery. A win's a win.",
        ]),
        strong: true,
      };
    }
    return {
      text: say("w-plain", [
        `Won by ${by(gap)}.`,
        `Handled it by ${by(gap)}.`,
        `Took care of business by ${by(gap)}.`,
        `Won by ${by(gap)}. Clean. Unremarkable. Fine.`,
      ]),
      strong: false,
    };
  }

  // Loss.
  if (pf === 0) {
    return {
      text: say("l-shutout", [
        "Got shut out. You bet on a team that did not score.",
        "Zero points. Not a typo. Zero.",
      ]),
      strong: true,
    };
  }
  if (l.ot) {
    return {
      text: say("l-ot", [
        "Lost in overtime. Sixty minutes of hope, a commercial break, then a gut punch.",
        "Made it to overtime just to lose there. Cruel. Funny, but cruel.",
      ]),
      strong: true,
    };
  }
  if (pf >= 30) {
    return {
      text: say("l-highscore", [
        `Scored ${pf} and still lost. The defense had a tee time.`,
        `Put up ${pf} and lost anyway. Somebody check if the defense made the bus.`,
      ]),
      strong: true,
    };
  }
  if (pf <= 10) {
    return {
      text: say("l-lowscore", [
        `${cap(word(pf))} points. In sixty minutes of football.`,
        `Managed ${pf}. The offense was in airplane mode.`,
        `${cap(word(pf))} points. The punter had a career day.`,
      ]),
      strong: true,
    };
  }
  if (spread !== null && spread > 0 && gap < spread) {
    return {
      text: say("l-moral", [
        `Covered the ${spread} and lost the game. A moral victory, which pays nothing in a parlay.`,
        `Lost by ${by(gap)} getting ${spread}. Vegas would've paid you. I won't.`,
      ]),
      strong: true,
    };
  }
  if (bad(l.opp_record)) {
    return {
      text: say("l-badopp", [
        `Lost to a ${l.opp_record} team. Let that marinate.`,
        `Got beat by a ${l.opp_record} team. Those exist to lose to other people.`,
      ]),
      strong: true,
    };
  }
  if (gap >= 17) {
    return {
      text: say("l-blowout", [
        `Lost by ${gap}. The backups were in by the fourth quarter; your parlay was not.`,
        `Got boat-raced by ${gap}.`,
        `Lost by ${gap}. The other sideline was doing Gatorade baths in the third.`,
      ]),
      strong: true,
    };
  }
  if (gap <= 3) {
    return {
      text: say("l-close", [
        `Lost by ${by(gap)}. One kick. One stupid kick.`,
        `Lost by ${by(gap)}. That's one bad snap, one missed hold, one ruined parlay.`,
      ]),
      strong: true,
    };
  }
  if (f.home === true && isFav(f.role)) {
    return {
      text: say("l-homefav", [
        "Lost at home, as the favorite, in front of their own fans.",
        "Lost a home game they were supposed to win. The crowd booed. So should you.",
      ]),
      strong: true,
    };
  }
  return {
    text: say("l-plain", [
      `Lost by ${by(gap)}.`,
      `Came up ${by(gap)} short.`,
      `Dropped it by ${by(gap)}.`,
      `Lost by ${by(gap)}. No drama, no excuses, no points.`,
    ]),
    strong: false,
  };
}

// Smart or dumb — the only place each pick's odds are mentioned.
function pickCall(f: Facts, say: Say): string {
  const { p, role, l } = f;
  if (l.outcome === "push") return "";
  if (p === null) {
    return l.outcome === "win" ? "I'll allow it." : say("l-noodds", ["Wrong is wrong.", "The details don't help."]);
  }
  if (l.outcome === "win") {
    switch (role) {
      case "lock":
        return say("j-w-lock", [
          `At ${p}%, full credit, zero insight.`,
          `A ${p}% favorite won. Groundbreaking analysis.`,
          `You took the ${p}% chalk. The chalk did chalk things.`,
          `A ${p}% favorite won. I'll alert the media.`,
          `At ${p}%, you did the bare minimum, and the bare minimum worked.`,
        ]);
      case "favorite":
        return say("j-w-fav", [
          `At ${p}%, smart. Not brave, but smart.`,
          `${p}% and it hit. The sensible pick; nobody's writing songs about it.`,
          `A ${p}% favorite. Did the homework, got the grade.`,
          `At ${p}%, the pick a golden retriever would've made. Still counts.`,
          `${p}% and it came through. Correct, and about as daring as a mall cop.`,
        ]);
      case "tossup":
        return say("j-w-toss", [
          `A ${p}% coin flip you called. Don't call it research.`,
          `${p}%, and you got the fifty. Congrats on the coin.`,
        ]);
      case "underdog":
        return say("j-w-dog", [
          `At ${p}%, that's a real call. Genuinely smart. I hate it.`,
          `${p}% and it hit. The one pick on here worth bragging about.`,
          `Took the ${p}% side and cashed. Savor it; it's rare.`,
          `${p}%. You saw something Vegas didn't. Don't let it go to your head. Too late.`,
        ]);
      default:
        return say("j-w-long", [
          `A ${p}% shot. That's not analysis; it's a lottery ticket you'll bring up until March.`,
          `${p}%. You'll be chasing that feeling for years.`,
        ]);
    }
  }
  switch (role) {
    case "lock":
      return say("j-l-lock", [
        `At ${p}%, that was supposed to be the safe one.`,
        `${p}% and it still lost. The lock came unlocked.`,
        `Your ${p}% "lock" is now a cautionary tale.`,
        `At ${p}%, losing that took real effort. Not yours, but still.`,
      ]);
    case "favorite":
      return say("j-l-fav", [
        `At ${p}%, defensible pick, indefensible result.`,
        `Favored at ${p}% and folded. You bought the reputation, not the team.`,
        `A ${p}% favorite. The line said yes; the tape said no.`,
        `At ${p}%, it was supposed to come in. It did not come in.`,
        `${p}% and it lost. You'll be blaming the refs by lunch.`,
      ]);
    case "tossup":
      return say("j-l-toss", [
        `A ${p}% coin flip in a parlay. That's the dumb part.`,
        `${p}%, and you got the other fifty. Why was this on the ticket?`,
      ]);
    case "underdog":
      return say("j-l-dog", [
        `At ${p}%, losing was always the likeliest ending.`,
        `A ${p}% dog stayed a dog. Shocking.`,
        `You took the ${p}% side and acted surprised.`,
        `${p}% means they lose most of the time. This was most of the time.`,
      ]);
    default:
      return say("j-l-long", [
        `A ${p}% longshot in a parlay is a parlay with a hole in it.`,
        `${p}%. You didn't pick a team; you picked a reason to lose.`,
      ]);
  }
}

// Stable per ticket so a slip reads the same on every board refresh.
function seedFor(name: string, t: ExplainParlay): number {
  const key = `${name}|${t.legs.map((l) => l.team).join(",")}|${t.stake}`;
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function explainParlay(t: ExplainParlay, name: string): ParlayExplanation {
  const seed = seedFor(name, t);
  const say = makeSay(seed);
  const pickOne = <T,>(opts: T[], salt = 0): T => opts[(seed + salt) % opts.length];
  const { legs, stake, points } = t;
  const n = legs.length;
  const facts = legs.map(factsOf);
  const won = facts.filter((f) => f.l.outcome === "win");
  const lost = facts.filter((f) => f.l.outcome === "loss");
  const hasLegMath = legs.every((l) => typeof l.stake === "number" && typeof l.decimal === "number");
  const fullPrice = hasLegMath ? legs.reduce((p, l) => p * (l.decimal as number), 1) : t.combined;
  const oneIn = Math.round(fullPrice);

  // One leg per ticket gets team trash talk instead of a plain game call:
  // whichever has the least interesting box score, so no notable fact (a
  // shutout, an OT loss) gets bumped for it.
  const calls = facts.map((f) => gameCall(f, say));
  const banterable = facts
    .map((f, i) => ({ f, i }))
    .filter(({ f, i }) => !calls[i].strong && f.l.outcome !== "push" && TEAM_BANTER[f.l.team]);
  if (banterable.length > 0) {
    const { f, i } = pickOne(banterable, 1);
    const lines = TEAM_BANTER[f.l.team][f.l.outcome === "win" ? "win" : "loss"];
    calls[i] = { text: pickOne(lines, 2), strong: true };
  }

  const gameLines = facts.map((f, i) =>
    [anchor(f), calls[i].text, pickCall(f, say)].filter(Boolean).join(" "),
  );

  if (t.status === "won") {
    const dogs = won.filter((f) => isDog(f.role));
    const allFavs = facts.every((f) => isFav(f.role));
    const hero = dogs.length > 0 ? dogs.reduce((a, b) => ((b.p ?? 100) < (a.p ?? 100) ? b : a)) : null;
    const title = hero
      ? pickOne([
          `${hero.l.team} carried this ticket. Everyone else was along for the ride.`,
          `Smart. I hate it. ${hero.l.team} made it happen.`,
          `${hero.l.team} at ${hero.p}%? Bold. Annoyingly correct.`,
        ])
      : allFavs
        ? pickOne([
            `${cap(word(n))} favorites, one boring payday.`,
            "Smart. Boring, but smart.",
            "Chalk, chalk and more chalk. It cashed.",
            "The favorites hit. Contain your excitement.",
            `${cap(word(n))} favorites, ${word(n)} wins, zero personality.`,
          ])
        : pickOne(["It cashed. Calm down.", "It hit. Don't make it weird."]);
    const effective = legs.map((l) => (l.outcome === "push" ? 1 : (l.decimal ?? 1)));
    const closers = [
      hasLegMath
        ? `${stake} × ${effective.map((d) => d.toFixed(2)).join(" × ")} = ${signed(points)}. Don't spend it all in one week.`
        : `${signed(points)}. Don't spend it all in one week.`,
    ];
    if (oneIn >= 2) closers.push(`A 1-in-${oneIn} shot. No, you're not "due" for another.`);
    if (allFavs) closers.push(`You risked ${stake} to make ${signed(points)}. Safe, and the payout shows it.`);
    return { verdict: "SMART", title, lines: [...gameLines, pickOne(closers, 3)] };
  }

  // Busted. Dumb-ish only if every leg that lost was supposed to win.
  const verdict: Verdict = lost.length > 0 && lost.every((f) => isFav(f.role)) ? "DUMB-ISH" : "DUMB";
  let title: string;
  const ties = facts.length - won.length - lost.length;
  if (won.length === 0 && ties > 0) {
    title = `No wins. ${cap(word(ties))} tie${ties > 1 ? "s" : ""} and ${word(lost.length)} loss${lost.length > 1 ? "es" : ""}. The full range of not winning.`;
  } else if (won.length === 0) {
    title = pickOne([
      `0 for ${n}. Impressive, in a way.`,
      `${cap(word(n))} picks, ${word(lost.length)} losses. That's not a parlay; it's a donation.`,
      "You collected the whole set of losses.",
    ]);
  } else if (lost.length === 1) {
    const k = lost[0].l.team;
    title = pickOne([
      `${k} sank the whole ship.`,
      `One leg from glory. Thanks, ${k}.`,
      `${won.length} out of ${n}. Parlays don't grade on a curve.`,
      `${k} had one job.`,
    ]);
  } else {
    const w = listTeams(won.map((f) => f.l.team));
    title = pickOne([
      `${w} did ${won.length === 1 ? "its" : "their"} job. Nobody else got the memo.`,
      `${w} showed up. The rest of the ticket called in sick.`,
      `${won.length} for ${n}, and the ${word(won.length)} wasn't enough.`,
      `${w} carried the ticket. Straight into a wall.`,
      `${listTeams(lost.map((f) => f.l.team))} went down. ${w} deserved better teammates.`,
    ]);
  }

  const closers = [`The slip said "any loss: -${stake}" when you built it. In red. You hit save anyway.`];
  if (oneIn >= 2) {
    const paid = signed(Math.round(stake * fullPrice));
    closers.push(
      oneIn === 2
        ? `It would've paid ${paid}. The book had that as a coin flip, and you called tails.`
        : `It would've paid ${paid}. The book had that at 1 in ${oneIn}; you got one of the other ${oneIn - 1}.`,
    );
  }
  if (hasLegMath) {
    const plainAlt = facts.reduce((s, f) => s + (f.l.outcome === "win" ? (f.l.stake as number) : 0), 0);
    if (plainAlt > points) {
      closers.push(`As plain picks those teams bank ${signed(plainAlt)}. The boomer beat you by ${plainAlt - points}.`);
    }
  }
  return { verdict, title, lines: [...gameLines, pickOne(closers, 3)] };
}
