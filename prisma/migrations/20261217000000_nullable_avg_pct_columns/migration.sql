-- AlterTable
ALTER TABLE "AvgGrapplingStats" ALTER COLUMN "avgTdPct" DROP NOT NULL;

-- AlterTable
ALTER TABLE "AvgStrikingStats" ALTER COLUMN "avgSigStrPct" DROP NOT NULL,
ALTER COLUMN "avgSigStrAbsorbedPct" DROP NOT NULL;
