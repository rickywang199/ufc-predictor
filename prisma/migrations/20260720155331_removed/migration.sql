/*
  Warnings:

  - The `methodOfVictory` column on the `FightResults` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- AlterTable
ALTER TABLE "FightResults" DROP COLUMN "methodOfVictory",
ADD COLUMN     "methodOfVictory" TEXT;

-- DropEnum
DROP TYPE "MethodOfVictory";
