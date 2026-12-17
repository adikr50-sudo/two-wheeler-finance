-- Append-only audit history for showroom verification decisions.
CREATE TABLE IF NOT EXISTS showroom_review_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  showroom_id UUID NOT NULL REFERENCES showrooms(id) ON DELETE RESTRICT,
  reviewer_uid TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('verified','rejected')),
  review_reason TEXT NOT NULL CHECK (char_length(review_reason) BETWEEN 10 AND 500),
  previous_status TEXT NOT NULL CHECK (previous_status IN ('pending','verified','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showroom_review_events_showroom_idx
  ON showroom_review_events(showroom_id,created_at DESC);

CREATE OR REPLACE FUNCTION prevent_showroom_review_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Showroom review events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS showroom_review_events_immutable ON showroom_review_events;
CREATE TRIGGER showroom_review_events_immutable
BEFORE UPDATE OR DELETE ON showroom_review_events
FOR EACH ROW EXECUTE FUNCTION prevent_showroom_review_event_mutation();
