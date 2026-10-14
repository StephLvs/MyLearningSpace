
import type { APIRoute } from "astro";
import db from "../../lib/db";

export const prerender = false;

type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
};

type EventRow = {
  id: string;
  title: string;
  start: string;
  end: string;
  all_day: number;
};

// GET: Load calendar events
export const GET: APIRoute = () => {
  const rows = db
    .prepare(
      `SELECT id, title, start, end, all_day
       FROM calendar_events`
    )
    .all() as EventRow[];

  const events = rows.map((row) => ({
    id: row.id,
    title: row.title,
    start: row.start,
    end: row.end,
    allDay: Boolean(row.all_day),
    editable: !row.id.startsWith("task-"),
  }));

  return Response.json(events, {
    headers: { "Cache-Control": "no-store" },
  });
};

// PUT: Save calendar events
export const PUT: APIRoute = async ({ request }) => {
  let input: unknown;

  try {
    input = await request.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON" },
      { status: 400 }
    );
  }

  if (
    !Array.isArray(input) ||
    input.length > 10000 ||
    !input.every(
      (event): event is CalendarEvent =>
        event !== null &&
        typeof event === "object" &&
        typeof event.id === "string" &&
        event.id.length > 0 &&
        event.id.length <= 200 &&
        typeof event.title === "string" &&
        event.title.length <= 1000 &&
        typeof event.start === "string" &&
        typeof event.end === "string" &&
        !Number.isNaN(Date.parse(event.start)) &&
        !Number.isNaN(Date.parse(event.end)) &&
        Date.parse(event.end) > Date.parse(event.start) &&
        typeof event.allDay === "boolean"
    )
  ) {
    return Response.json(
      { error: "Invalid event data" },
      { status: 400 }
    );
  }

  const events = input as CalendarEvent[];

  if (new Set(events.map((event) => event.id)).size !== events.length) {
    return Response.json(
      { error: "Duplicate event IDs" },
      { status: 400 }
    );
  }

  const insert = db.prepare(`
    INSERT INTO calendar_events
      (id, title, start, end, all_day)
    VALUES
      (@id, @title, @start, @end, @all_day)
  `);

  
  const saveAll = db.transaction((items: CalendarEvent[]) => {
    // Only remove independent calendar events.
    // Keep events created by Planner tasks.
    db.prepare(`
      DELETE FROM calendar_events
      WHERE id NOT LIKE 'task-%'
    `).run();

    for (const event of items) {
      // Task sessions are controlled by the Planner API.
      if (event.id.startsWith("task-")) continue;

      insert.run({
        id: event.id,
        title: event.title,
        start: event.start,
        end: event.end,
        all_day: event.allDay ? 1 : 0,
      });
    }
  });

  try {
    saveAll(events);
  } catch {
    return Response.json(
      { error: "Database write failed" },
      { status: 500 }
    );
  }

  return Response.json({ success: true });
};
