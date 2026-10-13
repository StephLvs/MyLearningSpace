// React, CSS imports
// -----------------------------------------------------------------        
import { useEffect, useState } from "react"; // React hooks for state and lifecycle management
import "./planner.css";

// Data structures for projects and tasks
// -----------------------------------------------------------------
type Category = "Learning" | "Art";

type Task = {
  id: string;
  title: string;
  completed: boolean;
  scheduledStart?: string; //optional start date for the task
};


type Project = {
  id: string;
  name: string;
  category: Category;
  tasks: Task[];
};

// Local storage key for saving events (JSON dictionnary : keys-values)
// -----------------------------------------------------------------
const STORAGE_KEY = "personal-workspace-projects";

// Helper fct : Convert Date object to suitable HTML string
const CALENDAR_STORAGE_KEY = "personal-workspace-events";

function toLocalDateTime(date: Date): string {
  const offset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - offset)
    .toISOString()
    .slice(0, 16);
}


// React component : Planner
// -----------------------------------------------------------------
export default function Planner() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("Learning");
  const [taskInputs, setTaskInputs] = useState<Record<string, string>>({});
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, string>>({});
  const [durationInputs, setDurationInputs] = useState<Record<string, string>>({});

  // Load projects from browser storage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setProjects(JSON.parse(saved));
      }
    } catch {
      console.error("Could not load projects");
    }
    setLoaded(true);
  }, []);

  // Save projects whenever they change
  useEffect(() => {
    if (loaded) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    }
  }, [projects, loaded]);

  function addProject() {
    if (!name.trim()) return;

    const project: Project = {
      id: crypto.randomUUID(),
      name: name.trim(),
      category,
      tasks: [],
    };

    setProjects((previous) => [...previous, project]);
    setName("");
  }

  function deleteProject(projectId: string) {
    if (!window.confirm("Delete this project and its tasks?")) return;

    setProjects((previous) =>
      previous.filter((project) => project.id !== projectId)
    );
  }

  function addTask(projectId: string) {
    const title = taskInputs[projectId]?.trim();
    if (!title) return;

    const task: Task = {
      id: crypto.randomUUID(),
      title,
      completed: false,
    };

    setProjects((previous) =>
      previous.map((project) =>
        project.id === projectId
          ? { ...project, tasks: [...project.tasks, task] }
          : project
      )
    );

    setTaskInputs((previous) => ({
      ...previous,
      [projectId]: "",
    }));
  }

  function toggleTask(projectId: string, taskId: string) {
    setProjects((previous) =>
      previous.map((project) =>
        project.id === projectId
          ? {
              ...project,
              tasks: project.tasks.map((task) =>
                task.id === taskId
                  ? { ...task, completed: !task.completed }
                  : task
              ),
            }
          : project
      )
    );
  }

  function deleteTask(projectId: string, taskId: string) {
    setProjects((previous) =>
      previous.map((project) =>
        project.id === projectId
          ? {
              ...project,
              tasks: project.tasks.filter(
                (task) => task.id !== taskId
              ),
            }
          : project
      )
    );
  }
    
    // Function to schedule a task as a calendar event
    function scheduleTask(project: Project, task: Task) {
        const start = scheduleInputs[task.id];
        const duration = Number(durationInputs[task.id] ?? "60");

        if (
            !start ||
            !Number.isFinite(duration) ||
            duration < 15 ||
            !Number.isInteger(duration)
        ) {
            alert("Choose a start time and a valid duration.");
            return;
        }

        const startDate = new Date(start);

        if (Number.isNaN(startDate.getTime())) {
            alert("Invalid start date.");
            return;
        }

        const endDate = new Date(
            startDate.getTime() + duration * 60000
        );

        const calendarEvent = {
            id: `task-${task.id}`,
            title: `${project.name}: ${task.title}`,
            start,
            end: toLocalDateTime(endDate),
            allDay: false,
        };

        try {
            const stored = localStorage.getItem(CALENDAR_STORAGE_KEY);

            const existing: unknown = stored
            ? JSON.parse(stored)
            : [];

            if (!Array.isArray(existing)) {
            throw new Error("Invalid calendar data");
            }

            const otherEvents = existing.filter(
            (event) => event?.id !== calendarEvent.id
            );

            localStorage.setItem(
            CALENDAR_STORAGE_KEY,
            JSON.stringify([...otherEvents, calendarEvent])
            );

            setProjects((previous) =>
            previous.map((p) =>
                p.id === project.id
                ? {
                    ...p,
                    tasks: p.tasks.map((t) =>
                        t.id === task.id
                        ? { ...t, scheduledStart: start }
                        : t
                    ),
                    }
                : p
            )
            );
        } catch {
            alert("Could not save the calendar event.");
        }
    }


  return (
    <div className="planner">
      <form
        className="project-form"
        onSubmit={(event) => {
          event.preventDefault();
          addProject();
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
          <option value="Learning">Learning</option>
          <option value="Art">Art</option>
        </select>

        <button type="submit">Add project</button>
      </form>

      {(["Learning", "Art"] as Category[]).map((group) => (
        <section key={group} className="project-section">
          <h2>{group}</h2>

          {projects.filter((p) => p.category === group).length === 0 && (
            <p className="empty-message">No projects yet.</p>
          )}

          {projects
            .filter((project) => project.category === group)
            .map((project) => {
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
                      className="text-button danger-text"
                      onClick={() => deleteProject(project.id)}
                    >
                      Delete
                    </button>
                  </div>

                  <ul className="task-list">
                    {project.tasks.map((task) => (
                      <li key={task.id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={task.completed}
                            onChange={() =>
                              toggleTask(project.id, task.id)
                            }
                          />
                          <span className={
                            task.completed ? "completed" : ""
                          }>
                            {task.title}
                          </span>
                        </label>

                        <div className="schedule-controls">
                            <input
                                type="datetime-local"
                                aria-label={`Schedule ${task.title}`}
                                value={
                                scheduleInputs[task.id] ??
                                task.scheduledStart ??
                                ""
                                }
                                onChange={(event) =>
                                setScheduleInputs((previous) => ({
                                    ...previous,
                                    [task.id]: event.target.value,
                                }))
                            }
                            />

                            <input
                                type="number"
                                min="15"
                                step="15"
                                aria-label={`Duration for ${task.title} in minutes`}
                                value={durationInputs[task.id] ?? "60"}
                                onChange={(event) =>
                                setDurationInputs((previous) => ({
                                    ...previous,
                                    [task.id]: event.target.value,
                                }))
                                }
                            />

                            <button
                                type="button"
                                onClick={() => scheduleTask(project, task)}
                            >
                                {task.scheduledStart ? "Reschedule" : "Schedule"}
                            </button>
                        </div>


                        <button
                          className="text-button"
                          aria-label={`Delete ${task.title}`}
                          onClick={() =>
                            deleteTask(project.id, task.id)
                          }
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>

                  <form
                    className="task-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      addTask(project.id);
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
                    <button type="submit">Add</button>
                  </form>
                </article>
              );
            })}
        </section>
      ))}
    </div>
  );
}
