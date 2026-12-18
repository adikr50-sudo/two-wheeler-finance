ALTER TABLE showrooms ADD COLUMN IF NOT EXISTS district_name TEXT;
CREATE INDEX IF NOT EXISTS showrooms_district_state_idx
  ON showrooms(LOWER(state),LOWER(district_name))
  WHERE is_active=true AND verified_status='verified';
