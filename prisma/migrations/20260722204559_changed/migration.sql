-- DropForeignKey
ALTER TABLE "FightResults" DROP CONSTRAINT "FightResults_fighter1Id_fkey";

-- DropForeignKey
ALTER TABLE "FightResults" DROP CONSTRAINT "FightResults_fighter2Id_fkey";

-- AddForeignKey
ALTER TABLE "FightResults" ADD CONSTRAINT "FightResults_fighter1Id_fkey" FOREIGN KEY ("fighter1Id") REFERENCES "Fighter"("ufcStatsId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FightResults" ADD CONSTRAINT "FightResults_fighter2Id_fkey" FOREIGN KEY ("fighter2Id") REFERENCES "Fighter"("ufcStatsId") ON DELETE RESTRICT ON UPDATE CASCADE;
