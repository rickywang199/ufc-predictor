-- AlterTable
ALTER TABLE "FightResults" ALTER COLUMN "fightWeightClass" DROP NOT NULL,
ALTER COLUMN "roundsLasted" DROP NOT NULL,
ALTER COLUMN "roundsScheduled" DROP NOT NULL;
