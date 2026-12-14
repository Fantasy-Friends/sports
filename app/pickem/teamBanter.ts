// One-liners for each team, used by the parlay explainer when a team burned
// you (`loss`) or bailed you out (`win`). Sports-bar ribbing built on
// long-running fan lore — no player names and no "they're 4-9 this year"
// claims, so nothing here goes stale or wrong when rosters and records move.
// Keyed by the ESPN abbreviations the rest of Pick'em uses.

export const TEAM_BANTER: Record<string, { win: string[]; loss: string[] }> = {
  ARI: {
    win: ["Arizona came through. Mark the date; it may not happen again."],
    loss: ["Trusting Arizona is trusting a desert to have water.", "Arizona let you down. Even the cacti saw it coming."],
  },
  ATL: {
    win: ["Atlanta held a lead. Nobody say 28–3 near them."],
    loss: ["The Falcons blew it. A tale as old as 28–3.", "Atlanta and a lead go together like oil and water."],
  },
  BAL: {
    win: ["Baltimore ran it down their throats. Predictable. Effective."],
    loss: ["Baltimore looked unstoppable right up until the part that counted."],
  },
  BUF: {
    win: ["Somewhere in Buffalo a folding table is about to have a very bad night."],
    loss: ["Buffalo finding new ways to break hearts is a franchise tradition.", "The Bills broke your heart. They've had decades of practice."],
  },
  CAR: {
    win: ["Carolina won a football game and you were on it. Frame the slip."],
    loss: ["You had money on Carolina. On purpose.", "Carolina did Carolina things. You knew who they were."],
  },
  CHI: {
    win: ["The Bears won and you were there. Tell your grandkids."],
    loss: ["Betting on the Bears is a lifestyle, and the lifestyle is pain.", "Chicago let you down. Every QB they've ever had could've told you."],
  },
  CIN: {
    win: ["Cincinnati actually showed up. They don't always. Who Dey."],
    loss: ["The Bengals: all the talent, all the chaos, and now all your problem."],
  },
  CLE: {
    win: ["Cleveland won. Somewhere a man in a dog mask is weeping with joy."],
    loss: ["You trusted the Browns. That isn't a pick; it's a cry for help.", "Cleveland let you down. Cleveland has let a lot of people down."],
  },
  DAL: {
    win: ["Dallas won. You'll hear about it from someone whether you want to or not."],
    loss: ["Trusting the Cowboys when it matters is a personality flaw.", "America's Team did what America's Team does when it counts."],
  },
  DEN: {
    win: ["Denver came through. Mile High, highly profitable."],
    loss: ["Denver let you down. Thin air, thinner excuses."],
  },
  DET: {
    win: ["Detroit bit some kneecaps. You got paid."],
    loss: ["The Lions broke your heart. Historically speaking, that's on brand."],
  },
  GB: {
    win: ["Green Bay did Green Bay things. Cheese for everyone."],
    loss: ["Green Bay let you down. Lambeau is cold, and so is your ticket."],
  },
  HOU: {
    win: ["Houston came through. No problem."],
    loss: ["Houston, we have a problem. Sorry. It was right there."],
  },
  IND: {
    win: ["The Colts got it done. Horseshoe up."],
    loss: ["Indy let you down. All horseshoe, no luck."],
  },
  JAX: {
    win: ["Jacksonville won. DUUUVAL."],
    loss: ["You trusted Jacksonville. People have tried that. Same ending every time."],
  },
  KC: {
    win: ["Kansas City won. Of course they did. It's exhausting."],
    loss: ["You bet on Kansas City and they lost. Check whether the sky is still up there."],
  },
  LV: {
    win: ["Just win, baby. Turns out they did."],
    loss: ["The Raiders. In a parlay. On purpose.", "Las Vegas let you down. The house always wins; the Raiders, less so."],
  },
  LAC: {
    win: ["The Chargers didn't Charger it. Savor this rarity."],
    loss: ["The Chargers found a way to lose. They always find a way. It's the one thing they're elite at."],
  },
  LAR: {
    win: ["Rams win. Hollywood ending."],
    loss: ["The Rams went full Hollywood: big budget, bad ending."],
  },
  MIA: {
    win: ["Miami won. Must've been warm out."],
    loss: ["Miami let you down. Must've dipped below 60 degrees."],
  },
  MIN: {
    win: ["Minnesota won without needing a miracle. Weird for them."],
    loss: ["The Vikings ripping your heart out is an ancient Norse tradition."],
  },
  NE: {
    win: ["The Patriots won. Old habits."],
    loss: ["New England let you down. Welcome to how everyone else felt for twenty years."],
  },
  NO: {
    win: ["Who dat? Your winning leg, that's who."],
    loss: ["New Orleans let you down. Laissez les bons temps rouler — just not for you."],
  },
  NYG: {
    win: ["The Giants won. Big Blue, big surprise."],
    loss: ["You trusted the Giants. In this economy."],
  },
  NYJ: {
    win: ["The Jets won. Go check the sky for pigs."],
    loss: ["You put the Jets in a parlay. J-E-T-S, you knew how this ended."],
  },
  PHI: {
    win: ["Philly won. Somebody grease the poles."],
    loss: ["Philly let you down. Hide the batteries."],
  },
  PIT: {
    win: ["Pittsburgh ground out an ugly one. Peak Steelers."],
    loss: ["Pittsburgh lost. They'll still finish 9-8, because that's just physics."],
  },
  SEA: {
    win: ["Seattle won. They ran the ball this time."],
    loss: ["Seattle let you down. Should've run the ball."],
  },
  SF: {
    win: ["San Francisco did San Francisco things. Efficient. Annoying."],
    loss: ["The Niners let you down. All that talent, all that heartbreak."],
  },
  TB: {
    win: ["The Bucs won. Fire the cannons."],
    loss: ["Tampa let you down. Fire the cannons — at your slip."],
  },
  TEN: {
    win: ["The Titans won. Somebody's writing a country song about it."],
    loss: ["Tennessee let you down. Music City, sad song."],
  },
  WSH: {
    win: ["Washington won. Hail to whatever they're called these days."],
    loss: ["Washington let you down. They've done it under several names."],
  },
};
