-- The assessment became one supervised sitting with a fixed window, so the
-- paper needs a start time. It is set once, by the candidate pressing Start
-- with the invigilator beside them, and never moves: every deadline the server
-- enforces is computed from it plus the window the loaded paper publishes.
--
-- Nullable, and null means "has not begun". Existing rows therefore keep
-- working and simply show the Start screen.
ALTER TABLE "assessment_submissions" ADD COLUMN "started_at" TIMESTAMP(3);
