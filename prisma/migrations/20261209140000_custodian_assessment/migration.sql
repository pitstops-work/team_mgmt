-- Product Custodian hiring assessment (/recruitment/assessment).
-- The marking scheme is NOT in this repository: assessment_schemes.scheme_json
-- is seeded out of band from key/key.json in the private assessment repo by
-- scripts/load-custodian-scheme.ts, and is read only by lib/assessment/scheme.ts
-- (server-only).

-- CreateTable
CREATE TABLE "assessment_schemes" (
    "key" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "source_sha" TEXT,
    "scheme_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_schemes_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "assessment_submissions" (
    "id" TEXT NOT NULL,
    "assessment" TEXT NOT NULL DEFAULT 'custodian',
    "candidate_id" TEXT NOT NULL,
    "answers_json" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "submitted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_scores" (
    "submission_id" TEXT NOT NULL,
    "p1" INTEGER,
    "p2" INTEGER,
    "p3" INTEGER,
    "p4" INTEGER,
    "p5" INTEGER,
    "rejects" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "overrides" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "notes_json" JSONB NOT NULL DEFAULT '{}',
    "reviewer_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assessment_scores_pkey" PRIMARY KEY ("submission_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assessment_submissions_assessment_candidate_id_key" ON "assessment_submissions"("assessment", "candidate_id");

-- CreateIndex
CREATE INDEX "assessment_submissions_assessment_status_idx" ON "assessment_submissions"("assessment", "status");

-- AddForeignKey
ALTER TABLE "assessment_submissions" ADD CONSTRAINT "assessment_submissions_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_scores" ADD CONSTRAINT "assessment_scores_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "assessment_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_scores" ADD CONSTRAINT "assessment_scores_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
