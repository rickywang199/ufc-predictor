/*
  Warnings:

  - Added the required column `eventURL` to the `FightResults` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "FightResults" ADD COLUMN     "eventURL" TEXT NOT NULL;
