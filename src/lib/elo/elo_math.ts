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
