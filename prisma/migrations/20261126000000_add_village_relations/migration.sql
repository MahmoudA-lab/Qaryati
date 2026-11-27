CREATE TABLE "VillageRelation" (
  "id" TEXT NOT NULL,
  "villageAId" TEXT NOT NULL,
  "villageBId" TEXT NOT NULL,
  "relationType" TEXT NOT NULL DEFAULT 'NEIGHBORING',
  "distanceKm" DOUBLE PRECISION,
  "description" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VillageRelation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VillageRelation_distinct_villages_check" CHECK ("villageAId" <> "villageBId")
);

CREATE UNIQUE INDEX "VillageRelation_villageAId_villageBId_key"
  ON "VillageRelation"("villageAId", "villageBId");
CREATE INDEX "VillageRelation_villageAId_idx" ON "VillageRelation"("villageAId");
CREATE INDEX "VillageRelation_villageBId_idx" ON "VillageRelation"("villageBId");
CREATE INDEX "VillageRelation_createdById_idx" ON "VillageRelation"("createdById");

ALTER TABLE "VillageRelation"
  ADD CONSTRAINT "VillageRelation_villageAId_fkey"
  FOREIGN KEY ("villageAId") REFERENCES "Village"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VillageRelation"
  ADD CONSTRAINT "VillageRelation_villageBId_fkey"
  FOREIGN KEY ("villageBId") REFERENCES "Village"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VillageRelation"
  ADD CONSTRAINT "VillageRelation_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
