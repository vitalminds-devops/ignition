-- A Driver user links exactly one driver record, and other roles link none (AC-03.3).
-- Fails instead of changing data if an unlinked Driver user exists; the API never allowed one.
ALTER TABLE "users" DROP CONSTRAINT users_driver_link_only_for_drivers;
ALTER TABLE "users"
    ADD CONSTRAINT users_driver_link_matches_role CHECK ((role = 'DRIVER') = (driver_id IS NOT NULL));
