-- Contas separadas: cada link pertence a quem o enviou pelo WhatsApp.
-- Os usuários (número + hash da senha) são cadastrados fora do git: scripts/usuario.sh
CREATE TABLE users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  wa_id      TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,  -- sha256 (hex) da senha do app
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Recria items com dono; o mesmo link pode existir uma vez por usuário
CREATE TABLE items_new (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL DEFAULT 1,
  url           TEXT NOT NULL,
  source        TEXT NOT NULL,
  title         TEXT,
  description   TEXT,
  image         TEXT,
  category      TEXT NOT NULL DEFAULT 'outro',
  tags          TEXT NOT NULL DEFAULT '[]',
  note          TEXT,
  subject       TEXT,
  status        TEXT NOT NULL DEFAULT 'novo',
  needs_review  INTEGER NOT NULL DEFAULT 0,
  enriched_json TEXT,
  enriched_at   TEXT,
  wa_message_id TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, url)
);
INSERT INTO items_new (id, user_id, url, source, title, description, image, category, tags, note, subject, status,
                       needs_review, enriched_json, enriched_at, wa_message_id, created_at)
  SELECT id, 1, url, source, title, description, image, category, tags, note, subject, status,
         needs_review, enriched_json, enriched_at, wa_message_id, created_at FROM items;
DROP TABLE items;
ALTER TABLE items_new RENAME TO items;
CREATE INDEX idx_items_user_category ON items(user_id, category, status);
CREATE INDEX idx_items_user_created ON items(user_id, created_at DESC);
