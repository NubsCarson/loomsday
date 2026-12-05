-- Standalone app D1 schema for persistent shareable storyboard links

CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  tool TEXT NOT NULL,
  input TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '{}',
  storyboard_json TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  views INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_links_tool_created ON links(tool, created_at DESC);
