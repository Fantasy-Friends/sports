// The ⓘ on a settled parlay at "Meet me at the counter": explains how the
// ticket scored, in the voice of the coworker who walks you through things
// you didn't ask about — short, smug, never wrong about the math.
//
// The jokes vary; the numbers never do. Every figure follows the parlay
// rules in lib/nflPickem.ts scoreWeek, and the line it quotes back
// ("any loss: -X") is the copy the parlay builder really shows. If that copy
// changes, change the quote here too, or the receipt stops being a receipt.

type Outcome = "win" | "loss" | "push";

export type ExplainLeg = {
  game: string;
  team: string;
  outcome: Outcome;
  // Optional so an older cached payload without per-leg math still explains;
  // the lines that need them are skipped rather than guessed.
  stake?: number;
  decimal?: number;
};

export type ExplainParlay = {
  legs: ExplainLeg[];
  stake: number;
  combined: number;
  status: "won" | "busted";
  points: number;
};

export type ParlayExplanation = { title: string; lines: string[] };

const MINUS = "−";

const SIGNOFFS = [
  "You're welcome.",
  "Per my last explanation.",
  "Hope that helps. (It does.)",
  "Happy to take this offline.",
] as const;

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

function listTeams(teams: string[]): string {
  if (teams.length <= 1) return teams[0] ?? "";
  return `${teams.slice(0, -1).join(", ")} and ${teams[teams.length - 1]}`;
}

// Stable per ticket, so a slip reads the same on every render instead of
// reshuffling its jokes each time the board polls.
function seedFor(name: string, t: ExplainParlay): number {
  const key = `${name}|${t.legs.map((l) => l.team).join(",")}|${t.stake}`;
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function explainParlay(t: ExplainParlay, name: string): ParlayExplanation {
  const seed = seedFor(name, t);
  const signoff = SIGNOFFS[seed % SIGNOFFS.length];
  const { legs, stake, points } = t;
  const n = legs.length;
  const won = legs.filter((l) => l.outcome === "win");
  const lost = legs.filter((l) => l.outcome === "loss");
  const pushed = legs.filter((l) => l.outcome === "push");
  const hasLegMath = legs.every((l) => typeof l.stake === "number" && typeof l.decimal === "number");

  // What the ticket was priced at when built: every leg at its own odds.
  // (The slip's "combined" drops tied legs to 1.00 — right for the payout,
  // wrong for "what would it have paid if everything hit".)
  const fullPrice = hasLegMath ? legs.reduce((p, l) => p * (l.decimal as number), 1) : t.combined;
  const oneIn = Math.round(fullPrice);

  if (t.status === "won") {
    const effective = legs.map((l) => (l.outcome === "push" ? 1 : (l.decimal ?? 1)));
    const lines = [
      pushed.length > 0
        ? `Every leg came in except ${listTeams(pushed.map((l) => l.team))}, which tied and paid 1.00x. Showed up, contributed nothing.`
        : "Every leg came in. I'll allow it.",
      hasLegMath
        ? `${stake} × ${effective.map((d) => d.toFixed(2)).join(" × ")} = ${signed(points)}.`
        : `${stake} × ${x(t.combined)} = ${signed(points)}.`,
    ];
    if (oneIn >= 2) {
      lines.push(`That was a 1-in-${oneIn} shot. No, you're not "due" for another. That's not how any of this works.`);
    }
    lines.push(signoff);
    return { title: seed % 2 ? "It hit. Calm down." : "It cashed. Don't make it weird.", lines };
  }

  // Busted.
  const title =
    lost.length === n
      ? `0 for ${n}. That's not a parlay. That's a donation.`
      : lost.length === 1
        ? "One leg. That's all it takes."
        : `It didn't lose once. It lost ${lost.length === 2 ? "twice" : `${word(lost.length)} times`}.`;

  // Roll call, one sentence. Losses go in slip order, not kickoff order — it
  // never claims which one "killed it first", only that each one could.
  const roll: string[] = [];
  if (won.length > 0) {
    roll.push(`${listTeams(won.map((l) => `${l.team} ✓`))} ${won.length === 1 ? "changes" : "change"} nothing.`);
  }
  if (pushed.length > 0) {
    roll.push(`${listTeams(pushed.map((l) => `${l.team} ·`))} tied and sat it out.`);
  }
  if (won.length === 0 && lost.length >= 2) {
    roll.push(`${lost.map((l) => `${l.team} ✗`).join(", ")}. Any one of those kills it. You collected the set.`);
  } else {
    lost.forEach((l, i) =>
      roll.push(
        i === 0
          ? `${l.team} ✗ kills it.`
          : i === 1
            ? `${l.team} ✗ kills it again, for emphasis.`
            : `${l.team} ✗ is just kicking it.`,
      ),
    );
  }

  const lines = [
    `A parlay is one bet with ${word(n)} conditions, and the conditions are: all of them.`,
    roll.join(" "),
    hasLegMath && n > 1
      ? `Your ${stake} (${legs.map((l) => l.stake).join(" + ")}) rode as one chip, so it goes as one chip: ${signed(points)}.`
      : `Your ${stake} rode as one chip, so it goes as one chip: ${signed(points)}.`,
  ];

  if (oneIn >= 2) {
    lines.push(
      `${n === 2 ? "Both" : `All ${word(n)}`} hitting paid ${signed(Math.round(stake * fullPrice))}: the book's way of saying 1 in ${oneIn}. You got one of the other ${oneIn - 1}.`,
    );
  }

  if (hasLegMath) {
    const plainAlt = won.reduce((s, l) => s + (l.stake as number), 0);
    if (plainAlt > points) {
      lines.push(`As plain picks, those teams bank ${signed(plainAlt)}. The boomer beat you by ${plainAlt - points}.`);
    }
  }

  lines.push(`The slip said it in red when you built it: "any loss: -${stake}." ${signoff}`);
  return { title, lines };
}
