-- FoodZone demo data.
-- Run AFTER schema.sql. This keeps any existing admin account.
-- Demo halls, receivers, live food, one active reservation, one collected
-- reservation and two abuse flags are created.

USE foodzone;
SET time_zone = '+00:00';

DELETE FROM abuse_flags;
DELETE FROM reservations;
DELETE FROM posts;
DELETE FROM halls;
DELETE FROM users WHERE role = 'receiver';
DELETE FROM otp_codes;

INSERT INTO halls (name, address, lat, lng, phone, status, points, approved_at) VALUES
  ('Royal Palm Marquee', 'Main Boulevard, Gulberg III, Lahore', 31.5164000, 74.3461000,
   '03001234567', 'approved', 120, UTC_TIMESTAMP() - INTERVAL 60 DAY),
  ('Shalimar Bagh Marquee', 'Maulana Shaukat Ali Road, Johar Town, Lahore', 31.4704000, 74.2810000,
   '03007654321', 'approved', 86, UTC_TIMESTAMP() - INTERVAL 45 DAY),
  ('Gardenia Banquet', 'Phase 5, DHA, Lahore', 31.4722000, 74.4089000,
   '03001112223', 'pending', 0, NULL),
  ('Alhamra Banquet Hall', 'Township, Lahore', 31.4600000, 74.3200000,
   '03004445556', 'rejected', 0, NULL);

INSERT INTO users (role, phone, first_name, strikes, suspended) VALUES
  ('receiver', '03009876543', 'Ayesha', 1, 0),
  ('receiver', '03007778888', 'Bilal', 3, 1),
  ('receiver', '03005556677', 'Hina', 0, 0);

SET @royal  := (SELECT id FROM halls WHERE phone = '03001234567');
SET @shalimar := (SELECT id FROM halls WHERE phone = '03007654321');
SET @ayesha := (SELECT id FROM users WHERE phone = '03009876543');
SET @bilal  := (SELECT id FROM users WHERE phone = '03007778888');
SET @hina   := (SELECT id FROM users WHERE phone = '03005556677');

-- Live posts. Cooked times are relative to when the seed runs.
INSERT INTO posts
  (hall_id, food_type, notes, plates_total, plates_available, cooked_at, photo,
   pickup_window, status, created_at, expires_at)
VALUES
  (@royal, 'Chicken Biryani', 'Freshly cooked wedding biryani with raita. Bring your own container if possible.',
   40, 28, UTC_TIMESTAMP() - INTERVAL 40 MINUTE, 'seed-biryani.png', 60, 'live',
   UTC_TIMESTAMP() - INTERVAL 25 MINUTE, UTC_TIMESTAMP() + INTERVAL 35 MINUTE),

  (@royal, 'Mutton Karahi with Naan', 'Karahi packed in foil trays, naan included.',
   25, 21, UTC_TIMESTAMP() - INTERVAL 15 MINUTE, 'seed-karahi.png', 45, 'live',
   UTC_TIMESTAMP() - INTERVAL 10 MINUTE, UTC_TIMESTAMP() + INTERVAL 35 MINUTE),

  (@royal, 'Zarda Rice & Samosas', 'Sweet rice and fresh samosas from the dessert counter.',
   30, 22, UTC_TIMESTAMP() - INTERVAL 70 MINUTE, 'seed-dessert.png', 30, 'live',
   UTC_TIMESTAMP() - INTERVAL 12 MINUTE, UTC_TIMESTAMP() + INTERVAL 18 MINUTE),

  (@shalimar, 'Chicken Pulao', 'Mild pulao from an afternoon walima. Pickup from the side gate.',
   30, 18, UTC_TIMESTAMP() - INTERVAL 55 MINUTE, 'seed-pulao.png', 60, 'live',
   UTC_TIMESTAMP() - INTERVAL 40 MINUTE, UTC_TIMESTAMP() + INTERVAL 20 MINUTE),

  -- A finished post, useful for the hall report screen.
  (@royal, 'Chicken Qorma', 'Finished post from earlier today.',
   12, 7, UTC_TIMESTAMP() - INTERVAL 150 MINUTE, 'seed-karahi.png', 60, 'closed',
   UTC_TIMESTAMP() - INTERVAL 90 MINUTE, UTC_TIMESTAMP() - INTERVAL 30 MINUTE);

SET @biryani := (SELECT id FROM posts WHERE food_type = 'Chicken Biryani' AND hall_id = @royal);
SET @karahi  := (SELECT id FROM posts WHERE food_type = 'Mutton Karahi with Naan' AND hall_id = @royal);
SET @qorma   := (SELECT id FROM posts WHERE food_type = 'Chicken Qorma' AND hall_id = @royal);


-- Hina has one active reservation, so the hall dashboard is not empty.
INSERT INTO reservations
  (post_id, receiver_id, plates, status, created_at, expires_at)
VALUES
  (@karahi, @hina, 4, 'reserved', UTC_TIMESTAMP() - INTERVAL 2 MINUTE,
   UTC_TIMESTAMP() + INTERVAL 18 MINUTE);

-- A collected reservation on the closed post (points already awarded).
INSERT INTO reservations
  (post_id, receiver_id, plates, status, points_awarded, created_at, expires_at, collected_at)
VALUES
  (@qorma, @hina, 5, 'collected', 1, UTC_TIMESTAMP() - INTERVAL 90 MINUTE,
   UTC_TIMESTAMP() - INTERVAL 70 MINUTE, UTC_TIMESTAMP() - INTERVAL 80 MINUTE);

-- One open post flag for the Abuse Review screen.
INSERT INTO abuse_flags (kind, post_id, flagged_by, reason, status, created_at) VALUES
  ('post', @biryani, @ayesha, 'The food did not match the photo and tasted cold.', 'open',
   UTC_TIMESTAMP() - INTERVAL 5 MINUTE);

-- One receiver flag created when Bilal hit 3 strikes.
INSERT INTO abuse_flags (kind, receiver_id, reason, status, created_at) VALUES
  ('receiver', @bilal, 'Automatically suspended after 3 missed pickups.', 'open',
   UTC_TIMESTAMP() - INTERVAL 2 DAY);
````