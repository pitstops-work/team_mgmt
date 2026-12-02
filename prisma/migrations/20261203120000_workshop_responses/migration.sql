-- Workshop session pages (public/workshop/*.html): participant responses and
-- facilitator keys (sha256 only). Written only through the public
-- /api/workshop/ routes, which validate, cap sizes and cap rows per session.
-- CreateTable
CREATE TABLE "workshop_responses" (
    "id" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "session" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workshop_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workshop_keys" (
    "key_hash" TEXT NOT NULL,
    "label" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workshop_keys_pkey" PRIMARY KEY ("key_hash")
);

-- CreateIndex
CREATE INDEX "workshop_responses_session_idx" ON "workshop_responses"("session");

-- CreateIndex
CREATE UNIQUE INDEX "workshop_responses_device_id_session_key" ON "workshop_responses"("device_id", "session");

