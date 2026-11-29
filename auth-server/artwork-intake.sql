CREATE TABLE IF NOT EXISTS ma_intakes (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  invitation text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  received integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ma_intake_submissions (
  intake_id uuid NOT NULL REFERENCES ma_intakes(id),
  id uuid NOT NULL,
  details jsonb NOT NULL,
  image text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (intake_id, id)
);

-- Serialize submissions and closure/rotation for each invitation.
CREATE OR REPLACE FUNCTION ma_submit_artwork(
  invite text, submission uuid, artwork jsonb, jpeg text
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  intake ma_intakes%ROWTYPE;
BEGIN
  SELECT * INTO intake FROM ma_intakes WHERE invitation = invite FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'closed';
  END IF;
  IF EXISTS (SELECT 1 FROM ma_intake_submissions WHERE intake_id = intake.id AND id = submission) THEN
    IF EXISTS (
      SELECT 1 FROM ma_intake_submissions
      WHERE intake_id = intake.id AND id = submission AND details = artwork AND image = jpeg
    ) THEN
      RETURN 'received';
    END IF;
    RETURN 'different';
  END IF;
  IF NOT intake.active THEN
    RETURN 'closed';
  END IF;
  IF intake.received >= 200 THEN
    RETURN 'full';
  END IF;
  INSERT INTO ma_intake_submissions (intake_id, id, details, image)
    VALUES (intake.id, submission, artwork, jpeg);
  UPDATE ma_intakes SET received = received + 1 WHERE id = intake.id;
  RETURN 'received';
END;
$$;
