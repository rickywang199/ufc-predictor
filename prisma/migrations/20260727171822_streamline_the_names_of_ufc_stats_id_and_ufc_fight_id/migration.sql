-- DropForeignKey
ALTER TABLE "FightResults" DROP CONSTRAINT "FightResults_fighter1Id_fkey";

-- DropForeignKey
ALTER TABLE "FightResults" DROP CONSTRAINT "FightResults_fighter2Id_fkey";

-- DropForeignKey
ALTER TABLE "PerFightStats" DROP CONSTRAINT "PerFightStats_fightResultsId_fkey";

-- DropForeignKey
ALTER TABLE "PerFightStats" DROP CONSTRAINT "PerFightStats_fighterId_fkey";

-- DropIndex
DROP INDEX "PerFightStats_fighterId_fightResultsId_key";

-- AlterTable
ALTER TABLE "FightResults" RENAME COLUMN "fighter1Id" TO "ufcStatsId1";
ALTER TABLE "FightResults" RENAME COLUMN "fighter2Id" TO "ufcStatsId2";

-- AlterTable
ALTER TABLE "PerFightStats" RENAME COLUMN "fightResultsId" TO "ufcFightId";
ALTER TABLE "PerFightStats" RENAME COLUMN "fighterId" TO "ufcStatsId";

-- CreateIndex
CREATE UNIQUE INDEX "PerFightStats_ufcStatsId_ufcFightId_key" ON "PerFightStats"("ufcStatsId", "ufcFightId");

-- AddForeignKey
ALTER TABLE "FightResults" ADD CONSTRAINT "FightResults_ufcStatsId1_fkey" FOREIGN KEY ("ufcStatsId1") REFERENCES "Fighter"("ufcStatsId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FightResults" ADD CONSTRAINT "FightResults_ufcStatsId2_fkey" FOREIGN KEY ("ufcStatsId2") REFERENCES "Fighter"("ufcStatsId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerFightStats" ADD CONSTRAINT "PerFightStats_ufcStatsId_fkey" FOREIGN KEY ("ufcStatsId") REFERENCES "Fighter"("ufcStatsId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerFightStats" ADD CONSTRAINT "PerFightStats_ufcFightId_fkey" FOREIGN KEY ("ufcFightId") REFERENCES "FightResults"("ufcFightId") ON DELETE RESTRICT ON UPDATE CASCADE;