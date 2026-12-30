-- Run this ONCE in the Neon SQL Editor, AFTER the new code is deployed.
-- It keeps your data. It has no DELETE query.
BEGIN;

-- Soft delete flags: 0 = not deleted, 1 = deleted
ALTER TABLE posts   ADD COLUMN IF NOT EXISTS is_deleted SMALLINT NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1));
ALTER TABLE images  ADD COLUMN IF NOT EXISTS is_deleted SMALLINT NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1));
ALTER TABLE session ADD COLUMN IF NOT EXISTS is_active  SMALLINT NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1));
UPDATE posts SET is_deleted = 1 WHERE status = 'removed';

-- 3NF: this column only repeated status = 'collected'
ALTER TABLE reservations DROP COLUMN IF EXISTS points_awarded;

-- Show the 4 demo foods again for 7 days
UPDATE posts
   SET status = 'live', cooked_at = utc_now(),
       expires_at = utc_now() + interval '7 days',
       plates_available = plates_total
 WHERE id IN (1, 2, 3, 4) AND is_deleted = 0;

COMMIT;
