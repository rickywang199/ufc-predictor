/*
  Warnings:

  - The values [TIED,CANCELED] on the enum `fightStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `tieRecord` on the `Fighter` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[ufcFightId]` on the table `FightResults` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `eventLocation` to the `FightResults` table without a default value. This is not possible if the table is not empty.
  - Added the required column `ufcFightId` to the `FightResults` table without a default value. This is not possible if the table is not empty.
  - Added the required column `drawRecord` to the `Fighter` table without a default value. This is not possible if the table is not empty.
  - Added the required column `noContestRecord` to the `Fighter` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "fightStatus_new" AS ENUM ('WON', 'LOST', 'DRAW', 'NO_CONTEST');
ALTER TABLE "FightResults" ALTER COLUMN "fighterStatus1" TYPE "fightStatus_new" USING ("fighterStatus1"::text::"fightStatus_new");
ALTER TABLE "FightResults" ALTER COLUMN "fighterStatus2" TYPE "fightStatus_new" USING ("fighterStatus2"::text::"fightStatus_new");
ALTER TYPE "fightStatus" RENAME TO "fightStatus_old";
ALTER TYPE "fightStatus_new" RENAME TO "fightStatus";
DROP TYPE "public"."fightStatus_old";
COMMIT;

-- AlterTable
ALTER TABLE "FightResults" ADD COLUMN     "eventLocation" TEXT NOT NULL,
ADD COLUMN     "ufcFightId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Fighter" RENAME COLUMN "tieRecord" TO "drawRecord";
ALTER TABLE "Fighter" ADD COLUMN "noContestRecord" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "FightResults_ufcFightId_key" ON "FightResults"("ufcFightId");
