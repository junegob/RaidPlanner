-- raids_per_week stays as the maximum, so the previous version keeps working
-- while this one starts.
ALTER TABLE groups ADD COLUMN raids_per_week_min smallint NOT NULL DEFAULT 1;
UPDATE groups SET raids_per_week_min = raids_per_week;
ALTER TABLE groups ADD CONSTRAINT raids_per_week_range CHECK (raids_per_week_min BETWEEN 1 AND raids_per_week);
