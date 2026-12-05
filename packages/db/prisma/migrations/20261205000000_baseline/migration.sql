-- Baseline: exact schema of production as of 2026-12-05 (generated from a
-- restored pg_dump). Production was managed by 'prisma db push' until now;
-- mark this applied there with: prisma migrate resolve --applied 20261205000000_baseline

-- CreateEnum
CREATE TYPE "ActivityAction" AS ENUM ('CREATED', 'UPDATED', 'DELETED', 'STATUS_CHANGED', 'PUBLISHED', 'UPLOADED', 'REVIEWED', 'FLAGGED');

-- CreateEnum
CREATE TYPE "ActivityEntityType" AS ENUM ('ASSET', 'SET', 'LOCATION', 'CHARACTER', 'SCENE', 'SCRIPT', 'SCHEDULE', 'SHOOT_DAY');

-- CreateEnum
CREATE TYPE "AssetDepartment" AS ENUM ('PROPS', 'GRAPHICS', 'SPFX', 'SET_DEC', 'CONSTRUCTION', 'PICTURE_CARS', 'OTHER');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('IN_SOURCING', 'CONFIRMED', 'ON_SET', 'RETURNED', 'STRUCK');

-- CreateEnum
CREATE TYPE "AssetSubDepartment" AS ENUM ('GREENS', 'MGFX');

-- CreateEnum
CREATE TYPE "ChangeFlag" AS ENUM ('NONE', 'MODIFIED', 'ADDED', 'OMITTED', 'RENUMBERED');

-- CreateEnum
CREATE TYPE "ContinuityState" AS ENUM ('PRESENT', 'ABSENT', 'MODIFIED', 'HERO', 'DAMAGED', 'DRESSED', 'STRUCK');

-- CreateEnum
CREATE TYPE "FileCategory" AS ENUM ('PICTURE', 'DRAWING');

-- CreateEnum
CREATE TYPE "IntExt" AS ENUM ('INT', 'EXT', 'INT_EXT');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('STUDIO_STAGE', 'EXTERIOR', 'VEHICLE', 'PRACTICAL_INTERIOR', 'BASE', 'OTHER');

-- CreateEnum
CREATE TYPE "NotificationUrgency" AS ENUM ('NORMAL', 'HIGH', 'URGENT', 'NEEDS_REVIEW');

-- CreateEnum
CREATE TYPE "PhotoCategory" AS ENUM ('REFERENCE', 'IN_PROGRESS', 'FINAL', 'ON_SET');

-- CreateEnum
CREATE TYPE "ProductionStatus" AS ENUM ('PRE_PRODUCTION', 'ACTIVE', 'WRAPPING', 'WRAPPED');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING_REVIEW', 'IN_REVIEW', 'APPROVED');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ART_DIRECTOR', 'PRODUCTION_DESIGNER', 'COORDINATOR', 'SET_DECORATOR', 'LEADMAN', 'PROPS_MASTER', 'VIEWER');

-- CreateEnum
CREATE TYPE "ScheduleStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "SetStatus" AS ENUM ('IDEATION', 'DESIGN', 'BUILD', 'DRESS', 'REHEARSAL', 'SHOOT', 'STRIKE', 'WRAPPED');

-- CreateEnum
CREATE TYPE "TimeOfDay" AS ENUM ('DAY', 'NIGHT', 'DAWN', 'DUSK', 'CONTINUOUS', 'LATER', 'MOMENTS_LATER');

-- CreateEnum
CREATE TYPE "WizardStatus" AS ENUM ('PENDING', 'COMPLETE', 'SKIPPED');

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "entityType" "ActivityEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityName" TEXT NOT NULL,
    "action" "ActivityAction" NOT NULL,
    "actorId" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "notes" TEXT,
    "dimensions" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "budgetCost" DECIMAL(10,2),
    "actualCost" DECIMAL(10,2),
    "sourceVendor" TEXT,
    "status" "AssetStatus" NOT NULL DEFAULT 'IN_SOURCING',
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "department" "AssetDepartment" NOT NULL DEFAULT 'OTHER',
    "greenNotes" TEXT,
    "greenNursery" TEXT,
    "greenSpecies" TEXT,
    "subDepartment" "AssetSubDepartment",

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetFile" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetSetMap" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "setId" TEXT NOT NULL,

    CONSTRAINT "AssetSetMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetTag" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetTagMap" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,

    CONSTRAINT "AssetTagMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Character" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "height" TEXT,
    "photograph" TEXT,
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Character_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CharacterAsset" (
    "id" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "setId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CharacterAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContinuityEvent" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "sceneNumber" TEXT NOT NULL,
    "state" "ContinuityState" NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContinuityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContinuityEventFile" (
    "id" TEXT NOT NULL,
    "continuityEventId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContinuityEventFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoordinatorVisibility" (
    "id" TEXT NOT NULL,
    "productionMemberId" TEXT NOT NULL,
    "showScript" BOOLEAN NOT NULL DEFAULT true,
    "showSchedule" BOOLEAN NOT NULL DEFAULT true,
    "showSets" BOOLEAN NOT NULL DEFAULT true,
    "showAssets" BOOLEAN NOT NULL DEFAULT true,
    "showLocations" BOOLEAN NOT NULL DEFAULT true,
    "showBudget" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoordinatorVisibility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GanttPhase" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GanttPhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LocationType" NOT NULL,
    "address" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationFile" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "fileType" "FileCategory" NOT NULL,
    "filename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "LocationFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "activityLogId" TEXT NOT NULL,
    "urgency" "NotificationUrgency" NOT NULL DEFAULT 'NORMAL',
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Production" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ProductionStatus" NOT NULL DEFAULT 'PRE_PRODUCTION',
    "startDate" TIMESTAMP(3),
    "wrapDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Production_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionMember" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scene" (
    "id" TEXT NOT NULL,
    "scriptId" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "sceneNumber" TEXT NOT NULL,
    "parentSceneId" TEXT,
    "intExt" "IntExt" NOT NULL,
    "scriptedLocationName" TEXT NOT NULL,
    "setId" TEXT,
    "timeOfDay" "TimeOfDay" NOT NULL,
    "synopsis" TEXT,
    "notes" TEXT,
    "pageCount" DECIMAL(5,3),
    "changeFlag" "ChangeFlag" NOT NULL DEFAULT 'NONE',
    "changeReviewed" BOOLEAN NOT NULL DEFAULT false,
    "wizardStatus" "WizardStatus" NOT NULL DEFAULT 'PENDING',
    "sceneText" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scene_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SceneAsset" (
    "id" TEXT NOT NULL,
    "sceneId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,

    CONSTRAINT "SceneAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SceneCharacter" (
    "sceneId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,

    CONSTRAINT "SceneCharacter_pkey" PRIMARY KEY ("sceneId","characterId")
);

-- CreateTable
CREATE TABLE "SceneSchedule" (
    "id" TEXT NOT NULL,
    "shootDayId" TEXT NOT NULL,
    "sceneId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SceneSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Schedule" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "publishedBy" TEXT,
    "status" "ScheduleStatus" NOT NULL DEFAULT 'DRAFT',
    "diffFromId" TEXT,
    "changeSummary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Script" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "versionLabel" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedBy" TEXT NOT NULL,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "wizardComplete" BOOLEAN NOT NULL DEFAULT false,
    "diffFromId" TEXT,
    "watermarkName" TEXT,

    CONSTRAINT "Script_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Set" (
    "id" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentSetId" TEXT,
    "level" INTEGER NOT NULL DEFAULT 1,
    "notes" TEXT,
    "scriptedAliases" TEXT[],
    "status" "SetStatus" NOT NULL DEFAULT 'IDEATION',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Set_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SetFile" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "fileType" "FileCategory" NOT NULL,
    "photoCategory" "PhotoCategory",
    "filename" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SetFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SetLocation" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SetLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SetPhase" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "phaseId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SetPhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShootDay" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "dayNumber" INTEGER NOT NULL,
    "date" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShootDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "showScriptDeletions" BOOLEAN NOT NULL DEFAULT true,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActivityLog_productionId_createdAt_idx" ON "ActivityLog"("productionId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "ActivityLog_productionId_entityType_idx" ON "ActivityLog"("productionId" ASC, "entityType" ASC);

-- CreateIndex
CREATE INDEX "Asset_productionId_department_idx" ON "Asset"("productionId" ASC, "department" ASC);

-- CreateIndex
CREATE INDEX "Asset_productionId_idx" ON "Asset"("productionId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "AssetSetMap_assetId_setId_key" ON "AssetSetMap"("assetId" ASC, "setId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "AssetTag_productionId_name_key" ON "AssetTag"("productionId" ASC, "name" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "AssetTagMap_assetId_tagId_key" ON "AssetTagMap"("assetId" ASC, "tagId" ASC);

-- CreateIndex
CREATE INDEX "Character_productionId_idx" ON "Character"("productionId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Character_productionId_name_key" ON "Character"("productionId" ASC, "name" ASC);

-- CreateIndex
CREATE INDEX "CharacterAsset_assetId_idx" ON "CharacterAsset"("assetId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "CharacterAsset_characterId_assetId_key" ON "CharacterAsset"("characterId" ASC, "assetId" ASC);

-- CreateIndex
CREATE INDEX "CharacterAsset_characterId_idx" ON "CharacterAsset"("characterId" ASC);

-- CreateIndex
CREATE INDEX "ContinuityEvent_assetId_idx" ON "ContinuityEvent"("assetId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "CoordinatorVisibility_productionMemberId_key" ON "CoordinatorVisibility"("productionMemberId" ASC);

-- CreateIndex
CREATE INDEX "GanttPhase_productionId_idx" ON "GanttPhase"("productionId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "GanttPhase_productionId_name_key" ON "GanttPhase"("productionId" ASC, "name" ASC);

-- CreateIndex
CREATE INDEX "Notification_userId_productionId_idx" ON "Notification"("userId" ASC, "productionId" ASC);

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId" ASC, "readAt" ASC, "createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ProductionMember_productionId_userId_key" ON "ProductionMember"("productionId" ASC, "userId" ASC);

-- CreateIndex
CREATE INDEX "Scene_productionId_idx" ON "Scene"("productionId" ASC);

-- CreateIndex
CREATE INDEX "Scene_scriptId_idx" ON "Scene"("scriptId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SceneAsset_sceneId_assetId_key" ON "SceneAsset"("sceneId" ASC, "assetId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SceneSchedule_sceneId_key" ON "SceneSchedule"("sceneId" ASC);

-- CreateIndex
CREATE INDEX "SceneSchedule_shootDayId_idx" ON "SceneSchedule"("shootDayId" ASC);

-- CreateIndex
CREATE INDEX "Schedule_productionId_idx" ON "Schedule"("productionId" ASC);

-- CreateIndex
CREATE INDEX "Script_productionId_idx" ON "Script"("productionId" ASC);

-- CreateIndex
CREATE INDEX "Set_parentSetId_idx" ON "Set"("parentSetId" ASC);

-- CreateIndex
CREATE INDEX "Set_productionId_idx" ON "Set"("productionId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SetLocation_setId_locationId_key" ON "SetLocation"("setId" ASC, "locationId" ASC);

-- CreateIndex
CREATE INDEX "SetPhase_phaseId_idx" ON "SetPhase"("phaseId" ASC);

-- CreateIndex
CREATE INDEX "SetPhase_setId_idx" ON "SetPhase"("setId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SetPhase_setId_phaseId_key" ON "SetPhase"("setId" ASC, "phaseId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ShootDay_scheduleId_dayNumber_key" ON "ShootDay"("scheduleId" ASC, "dayNumber" ASC);

-- CreateIndex
CREATE INDEX "ShootDay_scheduleId_idx" ON "ShootDay"("scheduleId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email" ASC);

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetFile" ADD CONSTRAINT "AssetFile_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetSetMap" ADD CONSTRAINT "AssetSetMap_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetSetMap" ADD CONSTRAINT "AssetSetMap_setId_fkey" FOREIGN KEY ("setId") REFERENCES "Set"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetTag" ADD CONSTRAINT "AssetTag_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetTagMap" ADD CONSTRAINT "AssetTagMap_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetTagMap" ADD CONSTRAINT "AssetTagMap_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "AssetTag"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Character" ADD CONSTRAINT "Character_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CharacterAsset" ADD CONSTRAINT "CharacterAsset_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CharacterAsset" ADD CONSTRAINT "CharacterAsset_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CharacterAsset" ADD CONSTRAINT "CharacterAsset_setId_fkey" FOREIGN KEY ("setId") REFERENCES "Set"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContinuityEvent" ADD CONSTRAINT "ContinuityEvent_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContinuityEventFile" ADD CONSTRAINT "ContinuityEventFile_continuityEventId_fkey" FOREIGN KEY ("continuityEventId") REFERENCES "ContinuityEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoordinatorVisibility" ADD CONSTRAINT "CoordinatorVisibility_productionMemberId_fkey" FOREIGN KEY ("productionMemberId") REFERENCES "ProductionMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GanttPhase" ADD CONSTRAINT "GanttPhase_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationFile" ADD CONSTRAINT "LocationFile_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_activityLogId_fkey" FOREIGN KEY ("activityLogId") REFERENCES "ActivityLog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionMember" ADD CONSTRAINT "ProductionMember_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionMember" ADD CONSTRAINT "ProductionMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scene" ADD CONSTRAINT "Scene_parentSceneId_fkey" FOREIGN KEY ("parentSceneId") REFERENCES "Scene"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scene" ADD CONSTRAINT "Scene_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scene" ADD CONSTRAINT "Scene_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "Script"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scene" ADD CONSTRAINT "Scene_setId_fkey" FOREIGN KEY ("setId") REFERENCES "Set"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SceneAsset" ADD CONSTRAINT "SceneAsset_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SceneAsset" ADD CONSTRAINT "SceneAsset_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "Scene"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SceneCharacter" ADD CONSTRAINT "SceneCharacter_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SceneCharacter" ADD CONSTRAINT "SceneCharacter_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "Scene"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SceneSchedule" ADD CONSTRAINT "SceneSchedule_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "Scene"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SceneSchedule" ADD CONSTRAINT "SceneSchedule_shootDayId_fkey" FOREIGN KEY ("shootDayId") REFERENCES "ShootDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_diffFromId_fkey" FOREIGN KEY ("diffFromId") REFERENCES "Schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Script" ADD CONSTRAINT "Script_diffFromId_fkey" FOREIGN KEY ("diffFromId") REFERENCES "Script"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Script" ADD CONSTRAINT "Script_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Set" ADD CONSTRAINT "Set_parentSetId_fkey" FOREIGN KEY ("parentSetId") REFERENCES "Set"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Set" ADD CONSTRAINT "Set_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetFile" ADD CONSTRAINT "SetFile_setId_fkey" FOREIGN KEY ("setId") REFERENCES "Set"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetLocation" ADD CONSTRAINT "SetLocation_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetLocation" ADD CONSTRAINT "SetLocation_setId_fkey" FOREIGN KEY ("setId") REFERENCES "Set"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetPhase" ADD CONSTRAINT "SetPhase_phaseId_fkey" FOREIGN KEY ("phaseId") REFERENCES "GanttPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetPhase" ADD CONSTRAINT "SetPhase_setId_fkey" FOREIGN KEY ("setId") REFERENCES "Set"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShootDay" ADD CONSTRAINT "ShootDay_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

