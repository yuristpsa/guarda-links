CREATE TABLE items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  url           TEXT NOT NULL UNIQUE,
  source        TEXT NOT NULL,            -- instagram | facebook | linkedin | youtube | ... | web
  title         TEXT,
  description   TEXT,
  image         TEXT,
  category      TEXT NOT NULL DEFAULT 'outro',
  tags          TEXT NOT NULL DEFAULT '[]', -- JSON array
  note          TEXT,                     -- texto que veio junto com o link
  subject       TEXT,                     -- nome da obra/produto (para enriquecimento)
  status        TEXT NOT NULL DEFAULT 'novo', -- novo | visto | arquivado
  needs_review  INTEGER NOT NULL DEFAULT 0,
  enriched_json TEXT,                     -- resultado da etapa 2
  enriched_at   TEXT,
  wa_message_id TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_items_category ON items(category, status);
CREATE INDEX idx_items_created ON items(created_at DESC);
