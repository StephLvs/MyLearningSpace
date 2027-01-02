import type { APIRoute } from "astro";
import db from "../../lib/db";
import {
  createSchedule,
  materializeThrough,
  recurrenceHorizon,
  isRepeatFrequency,
  validRepeatStart,
  validLocalDate,
} from "../../lib/recurring";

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
  task_id: string | null;
  task_title: string | null;
  project_name: string | null;
  category_color: string | null;
  series_id: string | null;  
};

type TaskLink = {
  id: string;
  project_name: string;
};

const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });

function isCalendarEvent(input: unknown): input is CalendarEvent {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const event = input as Record<string, unknown>;
  if (
    typeof event.id !== "string" || event.id.length === 0 || event.id.length > 200 ||
    typeof event.title !== "string" || !event.title.trim() || event.title.length > 1000 ||
    typeof event.start !== "string" || typeof event.end !== "string" ||
    typeof event.allDay !== "boolean"
  ) return false;

  const localFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  return (
    localFormat.test(event.start) && localFormat.test(event.end) &&
    Number.isFinite(Date.parse(event.start)) &&
    Number.isFinite(Date.parse(event.end)) &&
    Date.parse(event.end) > Date.parse(event.start)
  );
}

function findLinkedTask(eventId: string) {
  return db.prepare(`
    SELECT t.id, p.name AS project_name
    FROM calendar_events e
    JOIN tasks t ON e.task_id = t.id
    JOIN projects p ON p.id = t.project_id
    WHERE e.id = ?
  `).get(eventId) as TaskLink | undefined;
}

// GET: Read all calendar events, including linked task information
export const GET: APIRoute = ({ request }) => {

  // Generate recurring sessions up to the requested calendar date
  const url = new URL(request.url);
  const requestedEnd = url.searchParams.get("until");

  if (requestedEnd && !validLocalDate(requestedEnd)) {
    return fail("Invalid calendar date");
  }

  const horizon = recurrenceHorizon();

  materializeThrough(
    requestedEnd && requestedEnd > horizon
      ? requestedEnd
      : horizon
  );

  const rows = db.prepare(`
    SELECT e.id, e.title, e.start, e.end, e.all_day, e.series_id,
           t.id AS task_id, t.title AS task_title, p.name AS project_name, 
           c.color AS category_color
    FROM calendar_events e
    LEFT JOIN tasks t ON e.task_id = t.id
    LEFT JOIN projects p ON p.id = t.project_id
    LEFT JOIN categories c ON c.name = p.category
    ORDER BY e.start
  `).all() as EventRow[];

  return Response.json(rows.map((row) => ({
    id: row.id,
    title: row.title,
    start: row.start,
    end: row.end,
    allDay: Boolean(row.all_day),
    backgroundColor: row.category_color ?? undefined,
    borderColor: row.category_color ?? undefined,
    // Do not set editable:false for task events: they must be draggable.
    extendedProps: {
      taskId: row.task_id,
      taskTitle: row.task_title,
      projectName: row.project_name,
      seriesId: row.series_id,
    },
  })), { headers: { "Cache-Control": "no-store" } });
};

// POST: Create an ordinary or recurring calendar event
// -----------------------------------------------------------------
export const POST: APIRoute = async ({ request }) => {
  let input: unknown;

  try {
    input = await request.json();
  } catch {
    return fail("Invalid JSON");
  }

  if (!isCalendarEvent(input))
    return fail("Invalid event data");

  const repeat = (
    input as CalendarEvent & { repeat?: unknown }
  ).repeat ?? "none";

  if (
    !isRepeatFrequency(repeat) ||
    !validRepeatStart(input.start, repeat) ||
    !validLocalDate(input.end)
  ) {
    return fail("Invalid recurrence");
  }

  if (input.id.startsWith("task-"))
    return fail("Reserved event ID");

  try {
    db.transaction(() => {
      createSchedule({
        id: input.id,
        taskId: null,
        title: input.title.trim(),
        start: input.start,
        end: input.end,
        allDay: input.allDay,
        repeat,
      });
    })();

    return Response.json(
      { success: true },
      { status: 201 }
    );

  } catch (error) {
    console.error("Calendar POST failed:", error);

    return fail("Could not create event", 500);
  }
};

// PATCH: Update an event and, if linked, its Planner task in one transaction
export const PATCH: APIRoute = async ({ request }) => {
  let input: unknown;
  try { input = await request.json(); } catch { return fail("Invalid JSON"); }
  if (!isCalendarEvent(input)) return fail("Invalid event data");

  const existing = db.prepare("SELECT id FROM calendar_events WHERE id = ?").get(input.id);
  if (!existing) return fail("Event not found", 404);

  const linkedTask = findLinkedTask(input.id);
  if (input.id.startsWith("task-") && !linkedTask) return fail("Linked task not found", 409);
  if (linkedTask && input.allDay) return fail("Planner sessions cannot be all-day events");

  try {
    db.transaction(() => {
      const title = linkedTask
        ? `${linkedTask.project_name}: ${input.title.trim()}`
        : input.title.trim();

      db.prepare(`
        UPDATE calendar_events
        SET title = ?, start = ?, end = ?, all_day = ?
        WHERE id = ?
      `).run(title, input.start, input.end, input.allDay ? 1 : 0, input.id);

      if (linkedTask) {
        // Update the shared task title and its earliest scheduled session
        db.prepare(`
          UPDATE tasks
          SET title = ?,
              scheduled_start = (
                SELECT MIN(start)
                FROM calendar_events
                WHERE task_id = ?
              )
          WHERE id = ?
        `).run(
          input.title.trim(),
          linkedTask.id,
          linkedTask.id
        );

        // Synchronize the title of every associated session
        db.prepare(`
          UPDATE calendar_events
          SET title = ?
          WHERE task_id = ?
        `).run(title, linkedTask.id);

        // Synchronize the title of future recurring task sessions
        db.prepare(`
          UPDATE recurring_series
          SET title = ?
          WHERE task_id = ?
        `).run(title, linkedTask.id);
      }
    })();
    return Response.json({ success: true });
  } catch (error) {
    console.error("Calendar PATCH failed:", error);
    return fail("Could not update event", 500);
  }
};

// DELETE: Delete an ordinary event, or unschedule a task without deleting it
export const DELETE: APIRoute = async ({ request }) => {
  let input: unknown;
  try { input = await request.json(); } catch { return fail("Invalid JSON"); }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail("Invalid event ID");
  }
  const id = (input as { id?: unknown }).id;
  if (typeof id !== "string" || !id || id.length > 200) return fail("Invalid event ID");

  const existing = db.prepare(`
    SELECT id, series_id
    FROM calendar_events
    WHERE id = ?
  `).get(id) as
    | { id: string; series_id: string | null }
    | undefined;

  const scope = (input as { scope?: unknown }).scope;
  if (!existing) return fail("Event not found", 404);
  const linkedTask = findLinkedTask(id);
  if (id.startsWith("task-") && !linkedTask) return fail("Linked task not found", 409);

  try {
    db.transaction(() => {
      if (scope === "series" && existing.series_id) {
        // Delete the recurrence rule and all its generated sessions
        db.prepare(`
          DELETE FROM recurring_series WHERE id = ?
        `).run(existing.series_id);
      } else {
        // Delete only the selected occurrence
        db.prepare(`
          DELETE FROM calendar_events WHERE id = ?
        `).run(id);
      }
      if (linkedTask) {
        db.prepare(`
          UPDATE tasks
          SET scheduled_start = (
            SELECT MIN(start)
            FROM calendar_events
            WHERE task_id = ?
          )
          WHERE id = ?
        `).run(linkedTask.id, linkedTask.id);
      }
    })();
    return Response.json({ success: true });
  } catch (error) {
    console.error("Calendar DELETE failed:", error);
    return fail("Could not delete event", 500);
  }
};
