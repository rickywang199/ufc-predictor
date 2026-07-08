/*
  Warnings:

  - You are about to drop the column `fightName` on the `FightResults` table. All the data in the column will be lost.
  - You are about to drop the column `fighterAge` on the `Fighter` table. All the data in the column will be lost.
  - You are about to drop the column `fighterNationality` on the `Fighter` table. All the data in the column will be lost.
  - You are about to drop the column `weightClass` on the `Fighter` table. All the data in the column will be lost.
  - You are about to drop the column `winPct` on the `Fighter` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[ufcStatsId]` on the table `Fighter` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[fighterId,fightResultsId]` on the table `PerFightStats` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `eventName` to the `FightResults` table without a default value. This is not possible if the table is not empty.
  - Added the required column `fightDate` to the `FightResults` table without a default value. This is not possible if the table is not empty.
  - Added the required column `ufcStatsId` to the `Fighter` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MethodOfVictory" ADD VALUE 'MAJORITY_DECISION';
ALTER TYPE "MethodOfVictory" ADD VALUE 'NO_CONTEST';
ALTER TYPE "MethodOfVictory" ADD VALUE 'DQ';
ALTER TYPE "MethodOfVictory" ADD VALUE 'DOCTOR_STOPPAGE';

-- AlterTable
ALTER TABLE "AvgGrapplingStats" ALTER COLUMN "avgTd" DROP NOT NULL,
ALTER COLUMN "avgControlTimeSec" SET DATA TYPE DOUBLE PRECISION,
ALTER COLUMN "avgTdDefPct" DROP NOT NULL,
ALTER COLUMN "avgTimeControlled" SET DATA TYPE DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "FightResults" DROP COLUMN "fightName",
ADD COLUMN     "eventName" TEXT NOT NULL,
ADD COLUMN     "fightDate" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "methodOfVictory" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Fighter" DROP COLUMN "fighterAge",
DROP COLUMN "fighterNationality",
DROP COLUMN "weightClass",
DROP COLUMN "winPct",
ADD COLUMN     "fighterDOB" TIMESTAMP(3),
ADD COLUMN     "fighterHeight" DOUBLE PRECISION,
ADD COLUMN     "fighterStance" TEXT,
ADD COLUMN     "fighterWeight" DOUBLE PRECISION,
ADD COLUMN     "ufcStatsId" TEXT NOT NULL,
ALTER COLUMN "fighterClass" DROP NOT NULL,
ALTER COLUMN "fighterSubClass" DROP NOT NULL,
ALTER COLUMN "totalElo" DROP NOT NULL,
ALTER COLUMN "strikingElo" DROP NOT NULL,
ALTER COLUMN "grapplingElo" DROP NOT NULL,
ALTER COLUMN "fighterArmReach" DROP NOT NULL;

-- AlterTable
ALTER TABLE "PerGrapplingStats" ALTER COLUMN "tdPct" DROP NOT NULL,
ALTER COLUMN "tdDefPct" DROP NOT NULL,
ALTER COLUMN "tdDefPct" SET DATA TYPE DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "PerStrikingStats" ALTER COLUMN "sigStrPct" DROP NOT NULL,
ALTER COLUMN "sigStrAbsorbedPct" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Fighter_ufcStatsId_key" ON "Fighter"("ufcStatsId");

-- CreateIndex
CREATE UNIQUE INDEX "PerFightStats_fighterId_fightResultsId_key" ON "PerFightStats"("fighterId", "fightResultsId");
