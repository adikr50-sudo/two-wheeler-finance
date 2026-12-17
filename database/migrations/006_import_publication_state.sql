-- Allow a reviewed import row to be marked as published exactly once.
ALTER TABLE vehicle_import_rows
  DROP CONSTRAINT IF EXISTS vehicle_import_rows_status_check;
ALTER TABLE vehicle_import_rows
  ADD CONSTRAINT vehicle_import_rows_status_check
  CHECK (status IN ('pending','validated','approved','rejected','published'));
CREATE INDEX IF NOT EXISTS idx_vehicle_import_rows_published
  ON vehicle_import_rows(batch_id,status,row_number);
