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

  CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0,
  task_id TEXT,
  FOREIGN KEY (task_id)
    REFERENCES tasks(id)
    ON DELETE CASCADE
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
// Add task references to existing calendar events
// -----------------------------------------------------------------
const eventColumns = db.pragma(
  "table_info(calendar_events)"
) as { name: string }[];

if (!eventColumns.some((column) => column.name === "task_id")) {
  db.transaction(() => {
    db.exec(`
      ALTER TABLE calendar_events
      ADD COLUMN task_id TEXT
      REFERENCES tasks(id)
      ON DELETE CASCADE;

      UPDATE calendar_events
      SET task_id = (
        SELECT id FROM tasks
        WHERE calendar_events.id = 'task-' || tasks.id
      );
    `);
  })();
}

// Index calendar events by their associated task
// -----------------------------------------------------------------
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_events_task
    ON calendar_events(task_id);
`);
// Create the table containing indefinite recurrence rules
// -----------------------------------------------------------------
db.exec(`
  CREATE TABLE IF NOT EXISTS recurring_series (
    id TEXT PRIMARY KEY,
    task_id TEXT,
    title TEXT NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    all_day INTEGER NOT NULL DEFAULT 0,
    frequency TEXT NOT NULL,
    next_index INTEGER NOT NULL DEFAULT 1,

    FOREIGN KEY (task_id)
      REFERENCES tasks(id)
      ON DELETE CASCADE
  );
`);

// Associate calendar events with their recurrence series
// -----------------------------------------------------------------
const calendarColumns = db.pragma(
  "table_info(calendar_events)"
) as { name: string }[];

if (!calendarColumns.some((column) => column.name === "series_id")) {
  db.exec(`
    ALTER TABLE calendar_events
    ADD COLUMN series_id TEXT
    REFERENCES recurring_series(id)
    ON DELETE CASCADE;
  `);
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_events_series
    ON calendar_events(series_id);
`);
export default db;
