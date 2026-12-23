-- Rename instead of drop + add, so the levels already stored are kept.
ALTER TABLE "Fighter" RENAME COLUMN "fighterSubClass" TO "legKickLevel";
