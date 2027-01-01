import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const dataDirectory = join(process.cwd(), "data");

mkdirSync(dataDirectory, { recursive: true });

const db = new Database(
  join(dataDirectory, "workspace.db")
);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// Create tables if they don't exist
db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
  name TEXT PRIMARY KEY COLLATE NOCASE,
  color TEXT NOT NULL DEFAULT '#FFB6D5'
);
  
    INSERT OR IGNORE INTO categories (name, color)
    VALUES ('Learning', '#FFB6D5'),
           ('Art', '#B9EFD5');

  CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    all_day INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    FOREIGN KEY (category)
      REFERENCES categories(name)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    title TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    scheduled_start TEXT,
    FOREIGN KEY (project_id) 
      REFERENCES projects(id)
      ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_tasks_project
    ON tasks(project_id);
`);

export default db;
