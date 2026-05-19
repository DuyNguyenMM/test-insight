-- Run once if Alembic cannot run (must match migration c7a1b2d3e4f5).
-- Then stamp Alembic: alembic stamp c7a1b2d3e4f5
ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ NULL;
ALTER TABLE test_runs ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ NULL;
