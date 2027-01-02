// Recurring calendar sessions
// -----------------------------------------------------------------
import { randomUUID } from "node:crypto";
import db from "./db";

export type RepeatFrequency =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "yearly";

type SeriesRow = {
  id: string;
  task_id: string | null;
  title: string;
  start: string;
  end: string;
  all_day: number;
  frequency: Exclude<RepeatFrequency, "none">;
  next_index: number;
};

type Schedule = {
  id: string;
  taskId: string | null;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  repeat: RepeatFrequency;
};


// Validate a recurrence frequency
// -----------------------------------------------------------------
export function isRepeatFrequency(
  value: unknown
): value is RepeatFrequency {
  return [
    "none",
    "daily",
    "weekdays",
    "weekly",
    "biweekly",
    "monthly",
    "yearly",
  ].includes(value as string);
}


// Convert a local date into a date used for calendar calculations
// UTC calculations preserve the displayed local time across DST changes
// -----------------------------------------------------------------
function parseWallTime(value: string) {
  return new Date(`${value}:00Z`);
}

function formatWallTime(date: Date) {
  return date.toISOString().slice(0, 16);
}

export function validLocalDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return false;
  }

  const date = parseWallTime(value);

  return (
    Number.isFinite(date.getTime()) &&
    formatWallTime(date) === value
  );
}


// Convert the current date to local date and time
// -----------------------------------------------------------------
export function localDateTime(date: Date) {
  const offset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - offset)
    .toISOString()
    .slice(0, 16);
}


// Add a duration to a starting date
// -----------------------------------------------------------------
export function addMinutes(start: string, duration: number) {
  return formatWallTime(
    new Date(
      parseWallTime(start).getTime() + duration * 60000
    )
  );
}


// Generate a default horizon for future sessions
// -----------------------------------------------------------------
export function recurrenceHorizon() {
  const date = new Date();
  date.setDate(date.getDate() + 370);

  return localDateTime(date);
}


// Verify the selected recurrence
// -----------------------------------------------------------------
export function validRepeatStart(
  start: string,
  repeat: RepeatFrequency
) {
  if (!validLocalDate(start)) return false;

  if (repeat === "weekdays") {
    const day = parseWallTime(start).getUTCDay();

    return day !== 0 && day !== 6;
  }

  return true;
}


// Calculate the starting date of a recurring occurrence
// -----------------------------------------------------------------
function occurrenceStart(
  start: string,
  frequency: RepeatFrequency,
  index: number
) {
  const date = parseWallTime(start);

  switch (frequency) {
    case "daily":
      date.setUTCDate(date.getUTCDate() + index);
      break;

    case "weekly":
      date.setUTCDate(date.getUTCDate() + index * 7);
      break;

    case "biweekly":
      date.setUTCDate(date.getUTCDate() + index * 14);
      break;

    case "weekdays": {
      const weekday = date.getUTCDay();

      const weekends =
        Math.floor((weekday - 1 + index) / 5) * 2;

      date.setUTCDate(
        date.getUTCDate() + index + weekends
      );

      break;
    }

    case "monthly":
    case "yearly": {
      const originalDay = date.getUTCDate();

      date.setUTCDate(1);

      date.setUTCMonth(
        date.getUTCMonth() +
        index * (frequency === "yearly" ? 12 : 1)
      );

      // Adjust for months containing fewer days
      const lastDay = new Date(date.getTime());
      lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);

      date.setUTCDate(
        Math.min(originalDay, lastDay.getUTCDate())
      );

      break;
    }
  }

  return date;
}


// Create an ordinary event or the first event of a recurring series
// -----------------------------------------------------------------
export function createSchedule(schedule: Schedule) {
  const seriesId =
    schedule.repeat === "none"
      ? null
      : randomUUID();

  if (seriesId) {
    db.prepare(`
      INSERT INTO recurring_series
        (id, task_id, title, start, end, all_day, frequency)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      seriesId,
      schedule.taskId,
      schedule.title,
      schedule.start,
      schedule.end,
      schedule.allDay ? 1 : 0,
      schedule.repeat
    );
  }

  db.prepare(`
    INSERT INTO calendar_events
      (id, title, start, end, all_day, task_id, series_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    schedule.id,
    schedule.title,
    schedule.start,
    schedule.end,
    schedule.allDay ? 1 : 0,
    schedule.taskId,
    seriesId
  );
}


// Generate recurring sessions up to a requested date
// -----------------------------------------------------------------
export function materializeThrough(until: string) {
  const series = db.prepare(`
    SELECT * FROM recurring_series
  `).all() as SeriesRow[];

  const insertEvent = db.prepare(`
    INSERT INTO calendar_events
      (id, title, start, end, all_day, task_id, series_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  db.transaction(() => {
    for (const item of series) {
      let index = item.next_index;

      const duration =
        parseWallTime(item.end).getTime() -
        parseWallTime(item.start).getTime();

      let generated = 0;

      while (true) {
        const startDate = occurrenceStart(
          item.start,
          item.frequency,
          index
        );

        const start = formatWallTime(startDate);

        if (start >= until) break;

        // Protect against excessively large generation requests
        if (++generated > 10000) {
          throw new Error("Too many recurring events");
        }

        const end = formatWallTime(
          new Date(startDate.getTime() + duration)
        );

        insertEvent.run(
          randomUUID(),
          item.title,
          start,
          end,
          item.all_day,
          item.task_id,
          item.id
        );

        index++;
      }

      if (index !== item.next_index) {
        db.prepare(`
          UPDATE recurring_series
          SET next_index = ?
          WHERE id = ?
        `).run(index, item.id);
      }
    }
  })();
}