-- Logical scene identity across script versions.

-- CreateTable
CREATE TABLE "SceneKey" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "canonicalNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SceneKey_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "ContinuityEvent" ADD COLUMN     "sceneKeyId" TEXT;

-- AlterTable (sceneKeyId is made NOT NULL after the backfill below)
ALTER TABLE "Scene" ADD COLUMN     "sceneKeyId" TEXT,
ADD COLUMN     "suggestedMatchScore" DOUBLE PRECISION,
ADD COLUMN     "suggestedSceneKeyId" TEXT;

-- Backfill: one key per (production, scene number) for numbers read cleanly...
INSERT INTO "SceneKey" ("id", "productionId", "canonicalNumber", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "productionId", "sceneNumber", MIN("createdAt"), CURRENT_TIMESTAMP
FROM "Scene"
WHERE "sceneNumberNeedsReview" = false
GROUP BY "productionId", "sceneNumber";

UPDATE "Scene" s SET "sceneKeyId" = k."id"
FROM "SceneKey" k
WHERE s."sceneNumberNeedsReview" = false
  AND k."productionId" = s."productionId"
  AND k."canonicalNumber" = s."sceneNumber";

-- ...and a key of its own, with no number yet, for every scene whose number needs review.
INSERT INTO "SceneKey" ("id", "productionId", "canonicalNumber", "createdAt", "updatedAt")
SELECT "id", "productionId", NULL, "createdAt", CURRENT_TIMESTAMP
FROM "Scene"
WHERE "sceneKeyId" IS NULL;

UPDATE "Scene" SET "sceneKeyId" = "id" WHERE "sceneKeyId" IS NULL;

ALTER TABLE "Scene" ALTER COLUMN "sceneKeyId" SET NOT NULL;

-- Continuity events follow the key with the same number.
UPDATE "ContinuityEvent" e SET "sceneKeyId" = k."id"
FROM "Asset" a, "SceneKey" k
WHERE a."id" = e."assetId"
  AND k."productionId" = a."productionId"
  AND k."canonicalNumber" = e."sceneNumber";

-- CreateIndex
CREATE INDEX "SceneKey_productionId_idx" ON "SceneKey"("productionId");

-- CreateIndex
CREATE UNIQUE INDEX "SceneKey_productionId_canonicalNumber_key" ON "SceneKey"("productionId", "canonicalNumber");

-- CreateIndex
CREATE INDEX "ContinuityEvent_sceneKeyId_idx" ON "ContinuityEvent"("sceneKeyId");

-- CreateIndex
CREATE INDEX "Scene_sceneKeyId_idx" ON "Scene"("sceneKeyId");

-- AddForeignKey
ALTER TABLE "ContinuityEvent" ADD CONSTRAINT "ContinuityEvent_sceneKeyId_fkey" FOREIGN KEY ("sceneKeyId") REFERENCES "SceneKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scene" ADD CONSTRAINT "Scene_sceneKeyId_fkey" FOREIGN KEY ("sceneKeyId") REFERENCES "SceneKey"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scene" ADD CONSTRAINT "Scene_suggestedSceneKeyId_fkey" FOREIGN KEY ("suggestedSceneKeyId") REFERENCES "SceneKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SceneKey" ADD CONSTRAINT "SceneKey_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
