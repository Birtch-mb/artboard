-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AssetDepartment" ADD VALUE 'ART';
ALTER TYPE "AssetDepartment" ADD VALUE 'SCENIC';
ALTER TYPE "AssetDepartment" ADD VALUE 'GREENS';
ALTER TYPE "AssetDepartment" ADD VALUE 'VFX';
ALTER TYPE "AssetDepartment" ADD VALUE 'GRIP';
ALTER TYPE "AssetDepartment" ADD VALUE 'ELECTRIC';
ALTER TYPE "AssetDepartment" ADD VALUE 'LOCATION';
ALTER TYPE "AssetDepartment" ADD VALUE 'CAMERA';
ALTER TYPE "AssetDepartment" ADD VALUE 'PLAYBACK';

-- CreateTable
CREATE TABLE "SceneDepartmentNote" (
    "id" TEXT NOT NULL,
    "sceneId" TEXT NOT NULL,
    "department" "AssetDepartment" NOT NULL,
    "items" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SceneDepartmentNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SceneDepartmentNote_sceneId_idx" ON "SceneDepartmentNote"("sceneId");

-- CreateIndex
CREATE UNIQUE INDEX "SceneDepartmentNote_sceneId_department_key" ON "SceneDepartmentNote"("sceneId", "department");

-- AddForeignKey
ALTER TABLE "SceneDepartmentNote" ADD CONSTRAINT "SceneDepartmentNote_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "Scene"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

