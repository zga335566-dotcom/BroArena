ALTER TABLE characters ADD COLUMN sleep_until INTEGER NOT NULL DEFAULT 0;
CREATE INDEX characters_sleep ON characters(sleep_until) WHERE sleep_until > 0;
