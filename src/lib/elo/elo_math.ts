// Pure Elo math — no I/O, no Prisma. Safe to unit test and import anywhere.

export const K = 64; // K-factor for Elo rating updates
export const BASE_ELO = 1500; // Base Elo rating for new fighters

// Probability that fighter A beats fighter B given their current ratings.
export function expectedScore(eloA: number, eloB: number): number {
    return 1 / (1 + Math.pow(10, (eloB - eloA) / 400));
}

// New rating after a fight: current + K * (actual - expected), rounded to an integer.
export function updateElo(currentElo: number, actualScore: number, expectedScore: number): number {
    return Math.round(currentElo + K * (actualScore - expectedScore));
}

// ---- Pass 2: per-phase outcome signals (binary) ----
// Each returns fighter A's score for that phase: 1 = won, 0 = lost, 0.5 = tie.
// Returns null when there is no signal (skip the update for that phase).

export type StrikingLine = { kd: number; sigStr: number };
export type GrapplingLine = { td: number; subAtt: number; reversals: number; controlTimeSec: number };

// Who "won" the striking: more significant strikes landed, knockdowns weighted heavily.
export function strikingOutcome(a: StrikingLine, b: StrikingLine): number {
    const scoreA = a.sigStr + a.kd * 50;
    const scoreB = b.sigStr + b.kd * 50;
    if (scoreA === scoreB) return 0.5;
    return scoreA > scoreB ? 1 : 0;
}

// Who "won" the grappling: control time (seconds) plus takedowns/subs/reversals as
// seconds-equivalent value. Null when neither fighter grappled at all (no signal).
export function grapplingOutcome(a: GrapplingLine, b: GrapplingLine): number | null {
    const scoreA = a.controlTimeSec + a.td * 60 + a.subAtt * 30 + a.reversals * 30;
    const scoreB = b.controlTimeSec + b.td * 60 + b.subAtt * 30 + b.reversals * 30;
    if (scoreA === 0 && scoreB === 0) return null;
    if (scoreA === scoreB) return 0.5;
    return scoreA > scoreB ? 1 : 0;
}
