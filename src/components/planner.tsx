
// React, CSS imports
// -----------------------------------------------------------------
import { useEffect, useState } from "react";
import "./planner.css";
import DateTimePicker from "./DateTimePicker";
import { createPortal } from "react-dom";
import RepeatSelect from "./RepeatSelect";
import type { RepeatFrequency } from "../lib/recurring";

// Data structures for projects and tasks
// -----------------------------------------------------------------
type Category = string;

type CategoryInfo = {
  name: string;
  color: string;
};

type Task = {
  id: string;
  title: string;
  completed: boolean;
  scheduledStart: string | null; // Next upcoming scheduled session
  scheduledDuration: number | null;
  repeat: RepeatFrequency;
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
  const [taskInputs, setTaskInputs] = useState<Record<string, string>>({});
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, string>>({});
  const [durationInputs, setDurationInputs] = useState<Record<string, string>>({});
  const [repeatInputs, setRepeatInputs] = useState<
    Record<string, RepeatFrequency>
  >({});
  // React state for the project creation popup
  // -----------------------------------------------------------------
  const [showProjectEditor, setShowProjectEditor] = useState(false);
  // React states for editing a task
  // -----------------------------------------------------------------
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState("");

  // React states for editing a category
  // -----------------------------------------------------------------
  const [editingCategory, setEditingCategory] = useState(false);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [editingCategoryColor, setEditingCategoryColor] = useState("#FFB6D5");

  // React states for categories and navigation
  // -----------------------------------------------------------------
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [category, setCategory] = useState<Category>("");
  const [newCategoryColor, setNewCategoryColor] = useState("#FFB6D5");
  const [newCategory, setNewCategory] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);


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

    const data: CategoryInfo[] = await response.json();

    if (
      !Array.isArray(data) ||
      !data.every((item) =>
        item &&
        typeof item.name === "string" &&
        typeof item.color === "string"
      )
    ) {
      throw new Error("Invalid category data");
    }

    setCategories(data);

    setCategory((previous) =>
      data.some((item) => item.name === previous)
        ? previous
        : ""
    );
  }

  useEffect(() => {
    loadCategories().catch((err) => setError(err.message));
  }, []);


  // Create a new category
  // -----------------------------------------------------------------
  async function addCategory() {
    if (!newCategory.trim() || busy) return;

    const categoryName = newCategory.trim();

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: categoryName,
          color: newCategoryColor,
        }),
      });

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? "Could not create category");
      }

      await loadCategories();

      setCategory(categoryName);
      setSelectedProjectId(null);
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
      setEditingCategory(false);

      if (category === categoryName) {
        setCategory("");
        setSelectedProjectId(null);
      }

    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unknown error"
      );
    } finally {
      setBusy(false);
    }
  }

  // Open the category editor with its current values
  // -----------------------------------------------------------------
  function openCategoryEditor(item: CategoryInfo) {
    setEditingCategoryName(item.name);
    setEditingCategoryColor(item.color);
    setEditingCategory(true);
  }

  // Save category modifications in SQLite
  // -----------------------------------------------------------------
  async function editCategory() {
    if (busy || !editingCategoryName.trim()) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/categories", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          oldName: category,
          name: editingCategoryName.trim(),
          color: editingCategoryColor,
        }),
      });

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? "Could not edit category");
      }

      // Refresh categories and their associated projects
      await loadCategories();
      await loadProjects();

      setCategory(editingCategoryName.trim());
      setEditingCategory(false);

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
    if (!name.trim() || !category) return;

    const id = crypto.randomUUID();

    const success = await runAction("addProject", {
      id,
      name: name.trim(),
      category,
    });

    if (success) {
      setName("");
      setSelectedProjectId(id);
      setShowProjectEditor(false);
    }
  }


  // Delete a project and its tasks from SQLite
  // Associated calendar sessions are also deleted by the API
  // -----------------------------------------------------------------
  async function deleteProject(projectId: string) {
    if (!window.confirm("Delete this project and its tasks?")) {
      return;
    }

    const success = await runAction("deleteProject", {
      projectId,
    });

    if (success && selectedProjectId === projectId) {
      setSelectedProjectId(null);
    }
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

    // Enable editing for an existing task
  // -----------------------------------------------------------------
  function openTaskEditor(task: Task) {
    setEditingTaskId(task.id);
    setEditingTaskTitle(task.title);
  }

  // Save the modified task title in SQLite
  // -----------------------------------------------------------------
  async function editTask(taskId: string) {
    if (!editingTaskTitle.trim()) {
      setError("Task title cannot be empty.");
      return;
    }

    const success = await runAction("editTask", {
      taskId,
      title: editingTaskTitle.trim(),
    });

    if (success) {
      setEditingTaskId(null);
      setEditingTaskTitle("");
    }
  }

  // Cancel task title modifications
  // -----------------------------------------------------------------
  function cancelTaskEdit() {
    setEditingTaskId(null);
    setEditingTaskTitle("");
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
  // Schedule ordinary or recurring task sessions
  // -----------------------------------------------------------------
  async function scheduleTask(task: Task) {
    const start =
      scheduleInputs[task.id] ??
      task.scheduledStart;

    const duration = Number(
      durationInputs[task.id] ??
      task.scheduledDuration ??
      60
    );

    const repeat =
      repeatInputs[task.id] ??
      task.repeat;

    if (
      !start ||
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 1440
    ) {
      setError("Choose a valid time and duration.");
      return;
    }

    if (
      task.repeat !== "none" &&
      !window.confirm(
        "Replace the entire existing recurring schedule?"
      )
    ) {
      return;
    }

    const success = await runAction("scheduleTask", {
      taskId: task.id,
      start,
      duration,
      repeat,
    });

    if (success) {
      setScheduleInputs((previous) => {
        const updated = { ...previous };
        delete updated[task.id];
        return updated;
      });

      setDurationInputs((previous) => {
        const updated = { ...previous };
        delete updated[task.id];
        return updated;
      });

      setRepeatInputs((previous) => {
        const updated = { ...previous };
        delete updated[task.id];
        return updated;
      });
    }
  }


  // Filter projects belonging to the selected category
  // -----------------------------------------------------------------
  const categoryProjects = projects.filter(
    (project) => project.category === category
  );

  const activeCategory = categories.find(
    (item) => item.name === category
  );

  const selectedProject = categoryProjects.find(
    (project) => project.id === selectedProjectId
  );


  // React JSX : Planner interface
  // -----------------------------------------------------------------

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

        <input
          type="color"
          aria-label="Category color"
          value={newCategoryColor}
          onChange={(event) =>
            setNewCategoryColor(event.target.value)
          }
        />

        <button type="submit" disabled={busy || !newCategory.trim()}>
          Add category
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


      {/* Category navigation bar */}
      {/* ----------------------------------------------------------- */}
      <nav className="category-nav">
        {categories.map((item) => (
          <div
            key={item.name}
            className={`category-tab-group ${
              category === item.name ? "active" : ""
            }`}
            style={{
              backgroundColor:
                category === item.name
                  ? item.color
                  : "rgba(255, 255, 255, 0.6)",
              borderColor: item.color,
            }}
          >
            <button
              type="button"
              className="category-tab"
              disabled={busy}
              onClick={() => {
                setCategory(item.name);
                setSelectedProjectId(null);
                setEditingCategory(false);
              }}
            >
              {item.name}
            </button>

            <button
              type="button"
              className="text-button category-edit-icon"
              disabled={busy}
              aria-label={`Edit ${item.name}`}
              onClick={() => {
                if (category !== item.name) {
                  setSelectedProjectId(null);
                }

                setCategory(item.name);
                openCategoryEditor(item);
              }}
            >
              ✎
            </button>
          </div>
        ))}
      </nav>

      {/* Category editing popup */}
      {/* ----------------------------------------------------------- */}
      {editingCategory && typeof document !== "undefined" &&
        createPortal(
          <div className="category-modal-backdrop">
            <form
              className="category-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="category-modal-title"
              onSubmit={(event) => {
                event.preventDefault();
                void editCategory();
              }}
            >
              <h2 id="category-modal-title">Edit category</h2>

              <label>
                Category name
                <input
                  type="text"
                  value={editingCategoryName}
                  disabled={busy}
                  autoFocus
                  onChange={(event) =>
                    setEditingCategoryName(event.target.value)
                  }
                />
              </label>

              <label>
                Category color
                <input
                  type="color"
                  value={editingCategoryColor}
                  disabled={busy}
                  onChange={(event) =>
                    setEditingCategoryColor(event.target.value)
                  }
                />
              </label>

              <div className="category-modal-actions">
                <button
                  type="button"
                  className="category-delete-button"
                  disabled={busy}
                  onClick={() => void deleteCategory(category)}
                >
                  Delete
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditingCategory(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="category-save-button"
                  disabled={busy}
                >
                  Save
                </button>
              </div>
            </form>
          </div>,
          document.body
        )
      }
      {/* Project creation popup */}
      {/* ----------------------------------------------------------- */}
      {showProjectEditor && typeof document !== "undefined" &&
        createPortal(
          <div className="category-modal-backdrop">
            <form
              className="category-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="project-modal-title"
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy) void addProject();
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && !busy) {
                  setShowProjectEditor(false);
                }
              }}
            >
              <h2 id="project-modal-title">New project</h2>

              <label>
                Project name
                <input
                  type="text"
                  placeholder="New project name..."
                  value={name}
                  disabled={busy}
                  autoFocus
                  onChange={(event) =>
                    setName(event.target.value)
                  }
                />
              </label>

              {error && (
                <p role="alert" style={{ color: "#c0392b" }}>
                  {error}
                </p>
              )}

              <div className="category-modal-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowProjectEditor(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="category-save-button"
                  disabled={busy || !name.trim()}
                >
                  Add project
                </button>
              </div>
            </form>
          </div>,
          document.body
        )
      }

      {/* Display message when no categories exist */}
      {/* ----------------------------------------------------------- */}
      {categories.length === 0 && !loading && (
        <p className="empty-message">
          No categories yet. Create a category to get started.
        </p>
      )}

      {categories.length > 0 && !category && (
        <p className="empty-message">
          Select a category to display its projects.
        </p>
      )}


      {/* Form to create a new project */}
      {/* ----------------------------------------------------------- */}
      {category && (
        <>
          {/* Project navigation */}
          {/* ------------------------------------------------------- */}
          <nav className="project-nav" aria-label="Projects">
            {categoryProjects.map((project) => (
              <button
                key={project.id}
                type="button"
                disabled={busy}
                className={
                  selectedProjectId === project.id
                    ? "project-tab active"
                    : "project-tab"
                }
                style={{
                  borderColor: activeCategory?.color,
                  backgroundColor:
                    selectedProjectId === project.id && activeCategory
                      ? `color-mix(in srgb, ${activeCategory.color} 45%, white)`
                      : undefined,
                }}
                aria-pressed={selectedProjectId === project.id}
                onClick={() =>
                  setSelectedProjectId((previous) =>
                    previous === project.id ? null : project.id
                  )
                }
              >
                {project.name}
              </button>
            ))}
          </nav>

          {/* Button to create a new project */}
          {/* ------------------------------------------------------- */}
          <button
            type="button"
            className="add-project-button"
            aria-label="Add project"
            disabled={busy}
            onClick={() => {
              setName("");
              setError("");
              setShowProjectEditor(true);
            }}
          >
            +
          </button>         

          {categoryProjects.length === 0 && !loading && (
            <p className="empty-message">
              No projects yet. Create a project to get started.
            </p>
          )}

          {categoryProjects.length > 0 && !selectedProject && (
            <p className="empty-message">
              Select a project to display its tasks.
            </p>
          )}
        </>
      )}


      {/* Display the selected project */}
      {/* ----------------------------------------------------------- */}
      {!loading &&
        categoryProjects
          .filter((project) => project.id === selectedProjectId)
          .map((project) => {
            const completed = project.tasks.filter(
              (task) => task.completed
            ).length;

            return (
              <article
                className="project-card"
                key={project.id}
                style={{
                  borderLeft: activeCategory
                    ? `4px solid ${activeCategory.color}`
                    : undefined,
                }}
              >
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
                  {project.tasks.map((task) => (
                    <li key={task.id}>

                      {/* Task completion checkbox and title */}
                      {/* ----------------------------------------- */}
                      <div className="task-title-row">
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={task.completed}
                          aria-label={`Complete ${task.title}`}
                          onChange={() =>
                            void toggleTask(task.id)
                          }
                        />

                        {editingTaskId === task.id ? (
                          <div className="task-edit-controls">
                            <input
                              type="text"
                              aria-label="Edit task title"
                              value={editingTaskTitle}
                              autoFocus
                              onChange={(event) =>
                                setEditingTaskTitle(event.target.value)
                              }
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void editTask(task.id);
                                }

                                if (event.key === "Escape") {
                                  cancelTaskEdit();
                                }
                              }}
                            />

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void editTask(task.id)}
                            >
                              Save
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              className="text-button"
                              onClick={cancelTaskEdit}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <span
                              className={
                                task.completed ? "completed" : ""
                              }
                            >
                              {task.title}
                            </span>

                            <button
                              type="button"
                              className="text-button edit-task-button"
                              disabled={busy}
                              aria-label={`Edit ${task.title}`}
                              onClick={() => openTaskEditor(task)}
                            >
                              ✎
                            </button>
                          </>
                        )}
                      </div>

                      {/* Schedule the next task session */}
                      {/* ----------------------------------------- */}
                      <div className="schedule-controls">
                        <label className="next-session-label">
                          Next session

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
                        </label>

                        <input
                          type="number"
                          min="15"
                          max="1440"
                          step="15"
                          aria-label={`Duration for ${task.title}`}
                          value={
                            durationInputs[task.id] ??
                            task.scheduledDuration ??
                            60
                          }
                          disabled={busy}
                          onChange={(event) =>
                            setDurationInputs((previous) => ({
                              ...previous,
                              [task.id]: event.target.value,
                            }))
                          }
                        />

                        <RepeatSelect
                          value={
                            repeatInputs[task.id] ??
                            task.repeat
                          }
                          disabled={busy}
                          onChange={(value) =>
                            setRepeatInputs((previous) => ({
                              ...previous,
                              [task.id]: value,
                            }))
                          }
                        />

                        <button
                          type="button"
                          className={
                            task.scheduledStart
                              ? "reschedule-button"
                              : "schedule-button"
                          }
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
                  ))}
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
    </div>
  );
}
