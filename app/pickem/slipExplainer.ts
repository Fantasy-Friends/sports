// The ⓘ on every settled slip at "Meet me at the counter": explains how the
// ticket scored, in the voice of the coworker who walks you through things
// you didn't ask about — 110% sure of himself, never wrong about the math.
//
// The jokes vary; the numbers never do. Every figure quoted here is derived
// from the same rules as lib/nflPickem.ts scoreWeek, and every bit of UI copy
// it quotes back ("risk -X on a loss", "any loss: -X", "one loss burns the
// stake") is text the Pick'em page really shows. If that copy changes, change
// the quotes here too, or the receipts stop being receipts.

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

export type ExplainTicket =
  | {
      kind: "bet";
      game: string;
      team: string;
      stake: number;
      decimal: number;
      outcome: Outcome;
      points: number;
    }
  | {
      kind: "parlay";
      legs: ExplainLeg[];
      stake: number;
      combined: number;
      status: "won" | "busted";
      points: number;
    };

export type SlipExplanation = { title: string; lines: string[] };

const MINUS = "−";

const OPENERS = [
  "Great question. It isn't, but great question.",
  "Okay. Let's level-set, because I can tell from the question that we need to.",
  "Pull up a chair. This takes a minute, and you're going to need all of it.",
  "Happy to walk you through this. Again.",
  "I'm going to explain this once, slowly, and then we never speak of it again.",
] as const;

const SIGNOFFS = [
  "Hope that helps. (It does.)",
  "Let me know if you have questions. You won't.",
  "Per my last explanation.",
  "Happy to take this offline if you need a whiteboard.",
  "You're welcome.",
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

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${word(n)} times`;
}

// " (NO@CAR)", or nothing when the API couldn't label the game.
function at(game: string): string {
  return game && game !== "?" ? ` (${game})` : "";
}

function listTeams(teams: string[]): string {
  if (teams.length <= 1) return teams[0] ?? "";
  return `${teams.slice(0, -1).join(", ")} and ${teams[teams.length - 1]}`;
}

// Stable per slip, so the same ticket reads the same on every render instead
// of reshuffling its jokes each time the board polls.
function seedFor(name: string, ticket: ExplainTicket): number {
  const key =
    ticket.kind === "bet"
      ? `${name}|bet|${ticket.team}|${ticket.game}|${ticket.stake}`
      : `${name}|parlay|${ticket.legs.map((l) => l.team).join(",")}|${ticket.stake}`;
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function pick<T>(options: readonly T[], seed: number, salt: number): T {
  return options[(seed + salt) % options.length];
}

export function explainSlip(ticket: ExplainTicket, name: string): SlipExplanation {
  const seed = seedFor(name, ticket);
  const opener = pick(OPENERS, seed, 0);
  const signoff = pick(SIGNOFFS, seed, 1);
  return ticket.kind === "bet"
    ? explainBet(ticket, opener, signoff, seed)
    : explainParlay(ticket, opener, signoff, seed);
}

function explainBet(
  t: Extract<ExplainTicket, { kind: "bet" }>,
  opener: string,
  signoff: string,
  seed: number,
): SlipExplanation {
  const { team, game, stake, decimal, points } = t;

  if (t.outcome === "push") {
    return {
      title: "A tie. Nobody won, and that includes you.",
      lines: [
        `${game} ended level. No winner means no loser either — so for once, "not a loser" technically includes you.`,
        `The ${x(decimal)} doesn't apply. You don't get odds on nothing.`,
        `Your ${stake} comes back untouched: 0 points. Not a win. Not a loss. The universe looked at your bet and declined to engage.`,
        signoff,
      ],
    };
  }

  if (t.outcome === "loss") {
    return {
      title: pick(
        [`${team} lost, and so did your ${stake}.`, `${team} lost. The ${stake} went with them.`],
        seed,
        2,
      ),
      lines: [
        opener,
        `You bet ${stake} on ${team}${at(game)} at ${x(decimal)}. ${team} did not win. I want to start there, because everything else follows from it.`,
        `The ${x(decimal)} is a multiplier on winning. Not on effort. Not on vibes. Not on "they were up at the half." No win, no multiplier.`,
        `A losing bet costs its stake: ${signed(points)}. That number was on your card before you ever hit save — "risk -${stake} on a loss," in red, right under the button you pressed.`,
        `Here's the part that stings. A plain pick that loses costs zero. The boomer who picked ${team} without betting it lost nothing. You paid ${stake} points for the privilege of being wrong with conviction.`,
        signoff,
      ],
    };
  }

  // Win.
  const raw = stake * decimal;
  const extra = points - stake;
  const lines = [
    `You put ${stake} on ${team}${at(game)} at ${x(decimal)}. ${team} won. That's the whole trick. That's all betting is.`,
    `The math, since you'll ask: ${stake} × ${decimal.toFixed(2)} = ${raw.toFixed(2)}, which rounds to ${signed(points)}. We round. We're not animals.`,
  ];
  if (extra > 0) {
    lines.push(
      `Now the part everyone skips. A plain pick on ${team} would've banked ${stake} anyway. Betting it earned you ${extra} more than that — and you put ${stake} on the line to get it. ${extra} for ${stake}. That was the trade. It worked. This time.`,
    );
  } else {
    lines.push(
      `Fun fact: at ${x(decimal)} that bet paid exactly what a plain pick would have. You took on ${stake} points of risk to earn the same ${points}. Bold. Not smart. Bold.`,
    );
  }
  if (decimal < 1.5) {
    lines.push(
      `Also — ${x(decimal)} means Vegas had ${team} as a heavy favorite. You didn't find an edge. You found the favorite. Everybody can see the favorite. It's on the TV.`,
    );
  }
  lines.push(signoff);
  return {
    title: pick([`${team} cashed. Try to stay humble.`, `${team} hit. Let's not make it a personality.`], seed, 2),
    lines,
  };
}

function explainParlay(
  t: Extract<ExplainTicket, { kind: "parlay" }>,
  opener: string,
  signoff: string,
  seed: number,
): SlipExplanation {
  const { legs, stake, points } = t;
  const n = legs.length;
  const won = legs.filter((l) => l.outcome === "win");
  const lost = legs.filter((l) => l.outcome === "loss");
  const pushed = legs.filter((l) => l.outcome === "push");
  const hasLegMath = legs.every((l) => typeof l.stake === "number" && typeof l.decimal === "number");
  const legStakes = legs.map((l) => l.stake as number);

  // What the ticket was priced at when it was built: every leg at its own
  // odds. (The slip's "combined" drops pushed legs to 1.00 — right for the
  // payout, wrong for "what would it have paid if everything hit".)
  const fullPrice = hasLegMath ? legs.reduce((p, l) => p * (l.decimal as number), 1) : t.combined;
  const oneIn = Math.round(fullPrice);

  if (t.status === "won") {
    const effective = legs.map((l) => (l.outcome === "push" ? 1 : (l.decimal ?? 1)));
    const rawPayout = stake * effective.reduce((p, d) => p * d, 1);
    const plainAlt = hasLegMath ? won.reduce((s, l) => s + (l.stake as number), 0) : null;
    const lines = [
      `Every leg did its job: ${legs.map((l) => `${l.team}${l.outcome === "push" ? " ·" : " ✓"}`).join(", ")}. I'll grant you that's not nothing.`,
    ];
    if (pushed.length > 0) {
      lines.push(
        `${listTeams(pushed.map((l) => l.team))} tied, so ${pushed.length === 1 ? "that leg" : "those legs"} dropped to 1.00x. A push doesn't kill a parlay; it just stops paying. It's the leg that shows up to the meeting and contributes nothing. You've worked with that leg.`,
      );
    }
    lines.push(
      hasLegMath
        ? `The math: ${stake} × ${effective.map((d) => d.toFixed(2)).join(" × ")} = ${rawPayout.toFixed(1)}, rounded to ${signed(points)}. Your ${stake} was every leg's confidence points welded together (${legStakes.join(" + ")}).`
        : `The math: ${stake} × ${x(t.combined)} = ${signed(points)}.`,
    );
    if (oneIn >= 2) {
      lines.push(
        `At ${x(fullPrice)} the book had this at about 1 in ${oneIn}. Now, you may feel "hot." You may feel "due." You're neither. The next one is its own 1-in-${oneIn}. That isn't pessimism. That's independence. Look it up.`,
      );
    }
    if (plainAlt !== null) {
      lines.push(
        `As plain picks those teams would've banked ${plainAlt}. The parlay got you ${points - plainAlt} more. Enjoy it. Quietly.`,
      );
    }
    lines.push(signoff);
    return { title: pick(["It hit. Calm down.", "It cashed. Don't make it weird."], seed, 2), lines };
  }

  // Busted.
  const title =
    lost.length === n
      ? `${won.length} for ${n}. That's not a parlay. That's a donation.`
      : lost.length === 1
        ? "One leg. That's all it takes. That's all it has ever taken."
        : `It didn't lose once. It lost ${times(lost.length)}.`;

  const lines = [
    opener,
    `A parlay is not ${word(n)} bets. It is one bet with ${word(n)} conditions, and the conditions are: all of them. Not most of them. Not "the ones that mattered." All.`,
  ];

  // Roll call. Losses are numbered in slip order, not kickoff order — we
  // don't claim which one "killed it first", only that each one could.
  let lossNo = 0;
  for (const l of legs) {
    if (l.outcome === "win") {
      lines.push(`${l.team} ✓${at(l.game)} — great. Genuinely. It changes nothing, and I'll explain why.`);
    } else if (l.outcome === "push") {
      lines.push(`${l.team} ·${at(l.game)} — a tie, so it dropped to 1.00x. Didn't kill anything. Didn't help either.`);
    } else {
      lossNo += 1;
      lines.push(
        lossNo === 1
          ? `${l.team} ✗${at(l.game)} — that alone kills the ticket.`
          : lossNo === 2
            ? `${l.team} ✗${at(l.game)} — also kills the ticket. It was already dead. This one was for emphasis.`
            : `${l.team} ✗${at(l.game)} — and now we're just kicking it.`,
      );
    }
  }

  lines.push(
    hasLegMath && n > 1
      ? `Your stake was ${stake}: the ${legStakes.join(" + ")} confidence points from ${n === 2 ? "both" : `all ${word(n)}`} legs, welded into one chip. A parlay doesn't lose a leg at a time. It loses the whole chip at once: ${signed(points)}.`
      : `Your stake was ${stake}, all on one ticket. A parlay doesn't lose a leg at a time. It loses the whole thing at once: ${signed(points)}.`,
  );

  if (won.length > 0) {
    lines.push(
      `"But ${listTeams(won.map((l) => l.team))} won." I know. I was there. Inside a parlay a winning leg doesn't pay you a cent — it just keeps the ticket breathing long enough for another leg to finish it off.`,
    );
  }

  if (lost.length >= 2 && won.length === 0) {
    const rest = lost.length - 1;
    lines.push(
      `Nobody's calling this close, but for completeness: flip any one of these to a win and the other ${word(rest)} still ${rest === 1 ? "busts" : "bust"} it. You needed ${word(lost.length)} miracles. You got zero.`,
    );
  } else if (lost.length >= 2) {
    lines.push(
      `And "close" is doing a lot of work in your head right now. Flip ${lost[0].team} to a win and ${lost[1].team} still busts it. You didn't need one miracle. You needed ${word(lost.length)}.`,
    );
  } else if (lost.length === 1) {
    lines.push(
      `You were one leg away — which, in parlay terms, is exactly as far away as being every leg away. Busted is busted. There's no partial credit. This isn't fourth-grade math, where you get points for showing your work.`,
    );
  }

  if (oneIn >= 2) {
    lines.push(
      `Had every leg hit: ${stake} × ${x(fullPrice)} = ${signed(Math.round(stake * fullPrice))}. That ${x(fullPrice)} isn't the book being generous. It's the book telling you, in writing, that this comes in about 1 time in ${oneIn}. You took the 1-in-${oneIn} shot. You got one of the other ${oneIn - 1}.`,
    );
  }

  if (hasLegMath) {
    const straightAlt = legs.reduce(
      (s, l) =>
        s +
        (l.outcome === "win"
          ? Math.round((l.stake as number) * (l.decimal as number))
          : l.outcome === "loss"
            ? -(l.stake as number)
            : 0),
      0,
    );
    const plainAlt = won.reduce((s, l) => s + (l.stake as number), 0);
    lines.push(
      `For the record, the same ${word(n)} teams played any other way: as straight bets, ${signed(straightAlt)}. As plain picks — the boomer button — ${signed(plainAlt)}. The parlay: ${signed(points)}.`,
    );
    if (plainAlt > points) {
      lines.push(`The boomer beat you by ${plainAlt - points}. The boomer. Sit with that.`);
    }
  }

  lines.push(
    `And before you file a complaint: you were told. The tour said it. The slip said it when you built it, in red: "any loss: -${stake}." The rules under the scoreboard say "one loss burns the stake." This was never fine print. It was large print. It was the only print.`,
    signoff,
  );

  return { title, lines };
}
