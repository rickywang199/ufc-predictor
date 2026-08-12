import { PrismaClient } from "@prisma/client";
import { expectedScore } from "./elo_math";
import { calibrationReport, type Sample } from "./calibration";

const prisma = new PrismaClient();

// Evaluates how well pre-fight total ELO predicted actual fight outcomes.
// Uses the leak-free pre-fight snapshots, so each prediction was made before
// that fight's result existed (progressive / out-of-time validation).
export async function calibrate() {
    const fights = await prisma.fightResults.findMany({
        where: {
            fighter1PreElo: { not: null },
            fighter2PreElo: { not: null },
            fighterStatus1: { in: ["WON", "LOST"] }, // decisive fights only
        },
        select: { fighter1PreElo: true, fighter2PreElo: true, fighterStatus1: true },
    });

    // Two samples per fight — one from EACH fighter's perspective — so the
    // fighter-1-is-usually-the-winner ordering bias in the source data cancels
    // (symmetric evaluation, base rate 0.5).
    const samples: Sample[] = [];
    for (const f of fights) {
        const p1 = expectedScore(f.fighter1PreElo!, f.fighter2PreElo!);
        const f1Won = f.fighterStatus1 === "WON";
        samples.push({ predicted: p1, actual: f1Won ? 1 : 0 });       // fighter 1's view
        samples.push({ predicted: 1 - p1, actual: f1Won ? 0 : 1 });   // fighter 2's view
    }

    const report = calibrationReport(samples, 10);

    console.log(`\nCalibration of pre-fight TOTAL ELO  (n=${report.n} decisive fights)\n`);
    console.table(
        report.buckets
            .filter((b) => b.count > 0)
            .map((b) => ({
                bucket: `${b.lo.toFixed(1)}-${b.hi.toFixed(1)}`,
                predicted: b.predictedAvg.toFixed(3),
                actual: b.actualRate.toFixed(3),
                gap: (b.actualRate - b.predictedAvg).toFixed(3),
                n: b.count,
            }))
    );
    console.log(`Brier score : ${report.brier.toFixed(4)}   (lower better; 0.25 = coin flip)`);
    console.log(`Log loss    : ${report.logLoss.toFixed(4)}   (lower better; 0.693 = coin flip)`);
    console.log(`Accuracy    : ${(report.accuracy * 100).toFixed(1)}%\n`);
}
