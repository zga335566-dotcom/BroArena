ALTER TABLE characters ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN active_slot TEXT NOT NULL DEFAULT 'weapon1';
ALTER TABLE characters ADD COLUMN skill_points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN skills TEXT NOT NULL DEFAULT '["core"]';
ALTER TABLE characters ADD COLUMN tutorial_done INTEGER NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN quest TEXT NOT NULL DEFAULT '{"slime":"none","metNiece":false,"husband":"none","smith":"none"}';
ALTER TABLE characters ADD COLUMN courage_until INTEGER NOT NULL DEFAULT 0;
