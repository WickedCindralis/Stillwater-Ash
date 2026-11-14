ALTER TABLE memories
  ADD COLUMN IF NOT EXISTS final_score_override SMALLINT
  CHECK (final_score_override BETWEEN 1 AND 10);
