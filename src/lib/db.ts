
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const dataDirectory = join(process.cwd(), "data");

mkdirSync(dataDirectory, { recursive: true });

const databasePath = join(dataDirectory, "workspace.db");

// creates or opens the SQLite database file
const db = new Database(databasePath);

db.pragma("journal_mode = WAL");

// Create the calendar_events table if it doesn't exist
// Does not delete existing records
db.exec(`
  CREATE TABLE IF NOT EXISTS calendar_events ( 
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    all_day INTEGER NOT NULL DEFAULT 0
  );
`);

export default db;
