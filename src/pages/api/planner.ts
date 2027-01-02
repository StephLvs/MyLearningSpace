
import type { APIRoute } from "astro";
import db from "../../lib/db";
import {
  createSchedule,
  materializeThrough,
  recurrenceHorizon,
  isRepeatFrequency,
  validRepeatStart,
  localDateTime,
  addMinutes,
} from "../../lib/recurring";

import type {
  RepeatFrequency
} from "../../lib/recurring";

export const prerender = false;

type ProjectRow = {
  id: string;
  name: string;
  category: string;
};

type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  completed: number;
  scheduled_start: string | null;
  scheduled_duration: number | null;
  frequency: RepeatFrequency | null;
};

const badRequest = (message: string, status = 400) =>
  Response.json({ error: message }, { status });

const textValue = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= 200;

const validId = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 200;

// Get all projects and their tasks
export const GET: APIRoute = () => {
  const projects = db.prepare(
    "SELECT id, name, category FROM projects ORDER BY rowid"
  ).all() as ProjectRow[];

  // Generate upcoming recurring sessions
  materializeThrough(recurrenceHorizon());

  const now = localDateTime(new Date());

  const tasks = db.prepare(`
    SELECT
      t.id,
      t.project_id,
      t.title,
      t.completed,
      e.start AS scheduled_start,

      ROUND(
        (julianday(e.end) - julianday(e.start)) * 1440
      ) AS scheduled_duration,

      r.frequency

    FROM tasks t

    LEFT JOIN calendar_events e ON e.id = (
      SELECT id
      FROM calendar_events
      WHERE task_id = t.id
        AND start >= ?
      ORDER BY start, id
      LIMIT 1
    )

    LEFT JOIN recurring_series r
      ON r.task_id = t.id

    ORDER BY t.rowid
  `).all(now) as TaskRow[];

  return Response.json(
    projects.map((project) => ({
      ...project,
      tasks: tasks
        .filter((task) => task.project_id === project.id)
        .map((task) => ({
          id: task.id,
          title: task.title,
          completed: Boolean(task.completed),
          scheduledStart: task.scheduled_start,
          scheduledDuration: task.scheduled_duration,
          repeat: task.frequency ?? "none",
        })),
    })),
    { headers: { "Cache-Control": "no-store" } }
  );
};

// Perform an individual Planner operation
export const POST: APIRoute = async ({ request }) => {
  let body: Record<string, unknown>;

  try {
    const input: unknown = await request.json();

    if (!input || typeof input !== "object" ||
        Array.isArray(input)) {
      return badRequest("Invalid request");
    }

    body = input as Record<string, unknown>;
  } catch {
    return badRequest("Invalid JSON");
  }

  try {
    switch (body.action) {
      case "addProject": {
        if (!validId(body.id) || !textValue(body.name))
          return badRequest("Invalid project");

        if (typeof body.category !== "string")
          return badRequest("Invalid category");

        const category = db.prepare(`
          SELECT name FROM categories WHERE name = ?
        `).get(body.category) as { name: string } | undefined;

        if (!category)
          return badRequest("Category not found");

        db.prepare(
          `INSERT INTO projects (id, name, category)
           VALUES (?, ?, ?)`
        ).run(body.id, body.name.trim(), category.name);
        break;
      }

      case "deleteProject": {
        if (!validId(body.projectId))
          return badRequest("Invalid project ID");

        db.prepare(`
          DELETE FROM projects WHERE id = ?
        `).run(body.projectId);

        break;
      }

      case "addTask": {
        if (!validId(body.id) ||
            !validId(body.projectId) ||
            !textValue(body.title))
          return badRequest("Invalid task");

        db.prepare(`
          INSERT INTO tasks (id, project_id, title)
          VALUES (?, ?, ?)
        `).run(body.id, body.projectId, body.title.trim());
        break;
      }

      case "toggleTask": {
        if (!validId(body.taskId))
          return badRequest("Invalid task ID");

        db.prepare(`
          UPDATE tasks
          SET completed = CASE completed WHEN 0 THEN 1 ELSE 0 END
          WHERE id = ?
        `).run(body.taskId);
        break;
      }

      // Edit a task and its associated calendar event
      // -----------------------------------------------------------------
      case "editTask": {
        const { taskId, title } = body;

        if (
          typeof taskId !== "string" ||
          typeof title !== "string" ||
          !title.trim()
        ) {
          return badRequest("Invalid task title");
        }

        db.transaction(() => {
          const result = db.prepare(`
            UPDATE tasks
            SET title = ?
            WHERE id = ?
          `).run(title.trim(), taskId);

          if (result.changes === 0) {
            throw new Error("Task not found");
          }

          db.prepare(`
            UPDATE calendar_events
            SET title = (
              SELECT p.name
              FROM projects p
              JOIN tasks t ON t.project_id = p.id
              WHERE t.id = ?
            ) || ': ' || ?
            WHERE task_id = ?
          `).run(taskId, title.trim(), taskId);

          // Update the title used for future recurring sessions
          db.prepare(`
            UPDATE recurring_series
            SET title = (
              SELECT p.name
              FROM projects p
              JOIN tasks t ON t.project_id = p.id
              WHERE t.id = ?
            ) || ': ' || ?
            WHERE task_id = ?
          `).run(taskId, title.trim(), taskId);
        })();

        break;
      }

      case "deleteTask": {
        if (!validId(body.taskId))
          return badRequest("Invalid task ID");

        db.prepare(`
          DELETE FROM tasks WHERE id = ?
        `).run(body.taskId);

        break;
      }

      case "scheduleTask": {
        const repeat = body.repeat ?? "none";

        if (
          !validId(body.taskId) ||
          typeof body.start !== "string" ||
          !Number.isInteger(body.duration) ||
          (body.duration as number) < 15 ||
          (body.duration as number) > 1440 ||
          !isRepeatFrequency(repeat) ||
          !validRepeatStart(body.start, repeat)
        ) {
          return badRequest("Invalid schedule");
        }

        const start = body.start;
        const duration = body.duration as number;
        const end = addMinutes(start, duration);

        const task = db.prepare(`
          SELECT t.id, t.title, p.name AS project_name
          FROM tasks t
          JOIN projects p ON t.project_id = p.id
          WHERE t.id = ?
        `).get(body.taskId) as
          | {
              id: string;
              title: string;
              project_name: string;
            }
          | undefined;

        if (!task)
          return badRequest("Task not found", 404);

        db.transaction(() => {
          // Remove the previous recurring schedule
          db.prepare(`
            DELETE FROM recurring_series
            WHERE task_id = ?
          `).run(task.id);

          // Remove remaining ordinary sessions
          db.prepare(`
            DELETE FROM calendar_events
            WHERE task_id = ?
          `).run(task.id);

          // Create the new schedule
          createSchedule({
            id: crypto.randomUUID(),
            taskId: task.id,
            title: `${task.project_name}: ${task.title}`,
            start,
            end,
            allDay: false,
            repeat,
          });

          db.prepare(`
            UPDATE tasks
            SET scheduled_start = ?
            WHERE id = ?
          `).run(start, task.id);
        })();

        break;
      }

      default:
        return badRequest("Unknown action");
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error("Planner API error:", error);
    return Response.json(
      { error: "Database operation failed" },
      { status: 500 }
    );
  }
};
