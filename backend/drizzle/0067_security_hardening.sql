ALTER TABLE app.admins ADD COLUMN IF NOT EXISTS pin_version integer NOT NULL DEFAULT 1;
--> statement-breakpoint
UPDATE app.users SET bio_hash = NULL WHERE bio_hash IS NOT NULL;
--> statement-breakpoint
ALTER TABLE app.auth_sessions ADD COLUMN IF NOT EXISTS rotated_at timestamptz;
--> statement-breakpoint
WITH dup AS (
  SELECT id, row_number() OVER (PARTITION BY pack_id ORDER BY created_at ASC, id ASC) AS rn
  FROM app.complaints WHERE status = 'new'
)
UPDATE app.complaints SET status = 'rejected', reply = 'duplicate', decided_at = now()
WHERE id IN (SELECT id FROM dup WHERE rn > 1);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS complaints_pack_open ON app.complaints (pack_id) WHERE status = 'new';
