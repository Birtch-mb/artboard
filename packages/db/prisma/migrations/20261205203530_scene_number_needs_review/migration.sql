-- AlterTable
ALTER TABLE "Scene" ADD COLUMN     "sceneNumberNeedsReview" BOOLEAN NOT NULL DEFAULT false;

-- Scenes created before this change got positional placeholder numbers ("S12") when the
-- parser couldn't read a number. Flag them so an AD confirms them.
UPDATE "Scene" SET "sceneNumberNeedsReview" = true WHERE "sceneNumber" ~ '^S[0-9]+$';
