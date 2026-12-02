-- Development section: programs / assignments published by HR and admin.
-- CreateTable
CREATE TABLE "DevelopmentItem" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "resources" TEXT NOT NULL DEFAULT '[]',
    "audience" TEXT NOT NULL,
    "department" TEXT,
    "dueDate" TIMESTAMP(3),
    "required" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevelopmentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevelopmentAssignment" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "employeeNote" TEXT,
    "evidenceUrl" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevelopmentAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DevelopmentItem_status_idx" ON "DevelopmentItem"("status");

-- CreateIndex
CREATE INDEX "DevelopmentAssignment_employeeId_status_idx" ON "DevelopmentAssignment"("employeeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DevelopmentAssignment_itemId_employeeId_key" ON "DevelopmentAssignment"("itemId", "employeeId");

-- AddForeignKey
ALTER TABLE "DevelopmentAssignment" ADD CONSTRAINT "DevelopmentAssignment_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "DevelopmentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevelopmentAssignment" ADD CONSTRAINT "DevelopmentAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Keep the new tables out of Supabase's public web API (the app is unaffected).
ALTER TABLE "DevelopmentItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DevelopmentAssignment" ENABLE ROW LEVEL SECURITY;
