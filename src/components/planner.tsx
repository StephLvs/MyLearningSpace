// React, CSS imports
// -----------------------------------------------------------------
import { useEffect, useState } from "react";
import "./planner.css";
import DateTimePicker from "./DateTimePicker";

// Data structures for projects and tasks
// -----------------------------------------------------------------
type Category = string;
type Task = {
  id: string;
  title: string;
  completed: boolean;
  scheduledStart: string | null; // Optional scheduled start date; null when not scheduled
};

type Project = {
  id: string;
  name: string;
  category: Category;
  tasks: Task[];
};

// Calculate the end date based on the start date and duration
// -----------------------------------------------------------------
function calculateEndDate(start: string, duration: number): string {
  if (!start || !Number.isFinite(duration) || duration <= 0) return "";

  const startDate = new Date(start);

  if (Number.isNaN(startDate.getTime())) return "";

  const endDate = new Date(
    startDate.getTime() + duration * 60000
  );

  return (
    endDate.toLocaleDateString("en-GB") +
    " " +
    endDate.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
  );
}

// React component : Planner
// -----------------------------------------------------------------
export default function Planner() {

  // React states for projects, loading and API operations
  // -----------------------------------------------------------------
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // React states for project and task inputs
  // -----------------------------------------------------------------
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("Learning");
  const [taskInputs, setTaskInputs] = useState<Record<string, string>>({});
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, string>>({});
  const [durationInputs, setDurationInputs] = useState<Record<string, string>>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [newCategory, setNewCategory] = useState("");


  // Load projects and their tasks from the SQLite database through the API
  // -----------------------------------------------------------------
  async function loadProjects() {
    const response = await fetch("/api/planner", {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error("Could not load projects");
    }
    const data: Project[] = await response.json();
    setProjects(data);
  }


  // Load projects when the React component is mounted
  // -----------------------------------------------------------------
  useEffect(() => {
    loadProjects()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // Load categories from the database
  // -----------------------------------------------------------------
  async function loadCategories() {
    const response = await fetch("/api/categories", {
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error("Could not load categories");
    }

    const data: Category[] = await response.json();
    setCategories(data);
  }

  useEffect(() => {
    loadCategories().catch((err) => setError(err.message));
  }, []);
  
  // Create a new category
  // -----------------------------------------------------------------
  async function addCategory() {
    if (!newCategory.trim() || busy) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: newCategory.trim(),
        }),
      });

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? "Could not create category");
      }

      await loadCategories();
      setCategory(newCategory.trim());
      setNewCategory("");

    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unknown error"
      );
    } finally {
      setBusy(false);
    }
  }

  // Delete a category
// -----------------------------------------------------------------
async function deleteCategory(categoryName: string) {
  if (busy) return;

  if (!window.confirm(`Delete category "${categoryName}"?`)) {
    return;
  }

  setBusy(true);
  setError("");

  try {
    const response = await fetch("/api/categories", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: categoryName,
      }),
    });

    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error ?? "Could not delete category");
    }

    await loadCategories();

    if (category === categoryName) {
      setCategory("Learning");
    }

  } catch (error) {
    setError(
      error instanceof Error ? error.message : "Unknown error"
    );
  } finally {
    setBusy(false);
  }
}
  // Send an operation to the SQLite backend and refresh the projects
  // -----------------------------------------------------------------
  async function runAction(
    action: string,
    payload: Record<string, unknown>
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/planner", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action,
          ...payload,
        }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? "Operation failed");
      }

      // Refresh React state using the latest database contents
      await loadProjects();
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unknown error"
      );
      return false;
    } finally {
      setBusy(false);
    }
  }


  // Create a new project in SQLite
  // -----------------------------------------------------------------
  async function addProject() {
    if (!name.trim()) return;
    const success = await runAction("addProject", {
      id: crypto.randomUUID(),
      name: name.trim(),
      category,
    });
    if (success) {
      setName("");
    }
  }

  // Delete a project and its tasks from SQLite
  // Associated calendar sessions are also deleted by the API
  // -----------------------------------------------------------------
  async function deleteProject(projectId: string) {
    if (!window.confirm("Delete this project and its tasks?")) {
      return;
    }
    await runAction("deleteProject", {
      projectId,
    });
  }

  // Create a new task within an existing project
  // -----------------------------------------------------------------
  async function addTask(projectId: string) {
    const title = taskInputs[projectId]?.trim();
    if (!title) return;
    const success = await runAction("addTask", {
      id: crypto.randomUUID(),
      projectId,
      title,
    });

    if (success) {
      setTaskInputs((previous) => ({
        ...previous,
        [projectId]: "",
      }));
    }
  }

  // Change the completion status of a task
  // The API toggles the completed value in SQLite
  // -----------------------------------------------------------------
  async function toggleTask(taskId: string) {

    await runAction("toggleTask", {
      taskId,
    });
  }

  // Delete a task from SQLite
  // Its associated calendar event is also deleted by the API
  // -----------------------------------------------------------------
  async function deleteTask(taskId: string) {

    await runAction("deleteTask", {
      taskId,
    });
  }

  // Function to schedule a task as a calendar event and save it to SQLite
  // The API updates both the task and the calendar event in one transaction
  // -----------------------------------------------------------------
  async function scheduleTask(task: Task) {
    const start =
      scheduleInputs[task.id] ??
      task.scheduledStart;
    const duration = Number(durationInputs[task.id] ?? "60");

    // Verify that the starting time and duration are valid
    if (
      !start ||
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 1440
    ) {

      setError("Choose a valid time and duration (15–1440 minutes).");
      return;
    }

    // The server calculates the ending time and saves the event
    const success = await runAction("scheduleTask", {
      taskId: task.id,
      start,
      duration,
    });

    if (success) {
      // Clear the temporary input so the saved time is displayed
      setScheduleInputs((previous) => {
        const updated = { ...previous };
        delete updated[task.id];
        return updated;
      });
    }
  }


  // React JSX : Planner interface
  // ----------------------------------------------------------------

  return (
    <div className="planner">
      {/* Form to create a new category */}
      {/* ----------------------------------------------------------- */}
      <form
        className="category-form"
        onSubmit={(event) => {
          event.preventDefault();
          void addCategory();
        }}
      >
        <input
          placeholder="New category..."
          aria-label="New category name"
          value={newCategory}
          onChange={(event) => setNewCategory(event.target.value)}
        />

        <button type="submit" disabled={busy}>
          Add category
        </button>
      </form>
      {/* Form to create a new project */}
      {/* ----------------------------------------------------------- */}
      <form
        className="project-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void addProject();
        }}
      >
        <input
          aria-label="Project name"
          placeholder="New project name..."
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <select
          aria-label="Project category"
          value={category}
          onChange={(event) =>
            setCategory(event.target.value as Category)
          }
        >
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <button type="submit" disabled={busy}>
          Add project
        </button>

      </form>

      {/* Display API errors and loading status */}
      {/* ----------------------------------------------------------- */}
      {error && (
        <p role="alert" style={{ color: "#c0392b" }}>
          {error}
        </p>
      )}

      {loading && (
        <p>Loading projects...</p>
      )}

      {/* Display projects grouped by category */}
      {/* ----------------------------------------------------------- */}
      {!loading &&
        categories.map((group) => {
          const groupProjects = projects.filter(
            (project) => project.category === group
          );
          return (
            <section key={group} className="project-section">
              <div className="category-header">
                <h2>{group}</h2>

                {!["Learning", "Art"].includes(group) && (
                  <button
                    type="button"
                    className="delete-category-button"
                    disabled={busy}
                    onClick={() => void deleteCategory(group)}
                    aria-label={`Delete ${group}`}
                  >
                    ×
                  </button>
                )}
              </div>
              {groupProjects.length === 0 && (
                <p className="empty-message">
                  No projects yet.
                </p>
              )}

              {/* Display every project within the selected category */}
              {/* --------------------------------------------------- */}
              {groupProjects.map((project) => {
                const completed = project.tasks.filter(
                  (task) => task.completed
                ).length;
                return (
                  <article className="project-card" key={project.id}>
                    <div className="project-header">
                      <div>
                        <h3>{project.name}</h3>
                        <small>
                          {completed} / {project.tasks.length} tasks completed
                        </small>

                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        className="text-button danger-text"
                        onClick={() => void deleteProject(project.id)}
                      >
                        Delete
                      </button>
                    </div>

                    {/* Display the tasks belonging to this project */}
                    {/* ----------------------------------------------- */}
                    <ul className="task-list">
                      {project.tasks.map((task) => 
                        <li key={task.id}>
                          {/* Task completion checkbox */}
                          {/* ----------------------------------------- */}
                          <label>
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={task.completed}
                              onChange={() =>
                                void toggleTask(task.id)
                              }
                            />
                            <span
                              className={
                                task.completed ? "completed" : ""
                              }
                            >
                              {task.title}
                            </span>
                          </label>

                          {/* Schedule the task in the Calendar */}
                          {/* ----------------------------------------- */}
                          <div className="schedule-controls">
                            <DateTimePicker
                              ariaLabel={`Schedule ${task.title}`}
                              value={
                                scheduleInputs[task.id] ??
                                task.scheduledStart ??
                                ""
                              }
                              onChange={(value) =>
                                setScheduleInputs((previous) => ({
                                  ...previous,
                                  [task.id]: value,
                                }))
                              }
                              disabled={busy}
                            />
                            <input
                              type="text"
                              aria-label={`End date for ${task.title}`}
                              placeholder="End date"
                              value={calculateEndDate(
                                scheduleInputs[task.id] ??
                                task.scheduledStart ??
                                "",
                                Number(durationInputs[task.id] ?? "60")
                              )}
                              readOnly
/>
                            <input
                              type="number"
                              min="15"
                              max="1440"
                              step="15"
                              aria-label={`Duration for ${task.title} in minutes`}
                              value={
                                durationInputs[task.id] ?? "60"
                              }
                              onChange={(event) =>
                                setDurationInputs((previous) => ({
                                  ...previous,
                                  [task.id]: event.target.value,
                                }))
                              }
                            />

                            <button
                              type="button"
                              className={task.scheduledStart ? "reschedule-button" : "schedule-button"}
                              disabled={busy}
                              onClick={() => void scheduleTask(task)}
                            >
                              {task.scheduledStart
                                ? "Reschedule"
                                : "Schedule"}
                            </button>
                          </div>

                          {/* Delete the task */}
                          {/* ----------------------------------------- */}
                          <button
                            type="button"
                            disabled={busy}
                            className="text-button"
                            aria-label={`Delete ${task.title}`}
                            onClick={() => void deleteTask(task.id)}
                          >
                            ×
                          </button>
                        </li>
                      )}
                    </ul>

                    {/* Form to add a task to the current project */}
                    {/* ----------------------------------------------- */}
                    <form
                      className="task-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (!busy) void addTask(project.id);
                      }}
                    >
                      <input
                        aria-label={`New task for ${project.name}`}
                        placeholder="Add a task..."
                        value={taskInputs[project.id] ?? ""}
                        onChange={(event) =>
                          setTaskInputs((previous) => ({
                            ...previous,
                            [project.id]: event.target.value,
                          }))
                        }
                      />
                      <button type="submit" disabled={busy}>
                        Add
                      </button>
                    </form>
                  </article>
                );
              })}
            </section>
          );
        })}
    </div>
  );
}
