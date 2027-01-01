// React, FullCalendar, CSS Imports
// -----------------------------------------------------------------
import { useEffect, useState } from "react"; // React hooks for state and lifecycle management
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction"; // Date selection, event dragging, and resizing
import type {
  // arguments passed to event handlers / callbacks
  DateSelectArg,
  EventClickArg,
  EventDropArg,
  EventApi,
} from "@fullcalendar/core";
import DateTimePicker from "./DateTimePicker";
import "./studyCalendar.css";

// Event's data structure
// -----------------------------------------------------------------
type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  extendedProps?: {
    taskId: string | null;
    taskTitle: string | null;
    projectName: string | null;
  };
};

// Helper fct : Convert Date object to suitable HTML string
// -----------------------------------------------------------------
const toLocalDateTime = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset)
    // UTC string : YYYY-MM-DDTHH:mm:...
    .toISOString()
    .slice(0, 16);
};


// React component : StudyCalendar
// -----------------------------------------------------------------
export default function StudyCalendar() {
  // current array of events and function to update it
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  // is the component loaded (events must load before editing)
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // current event being updated (null if creating a new one)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [isPlannerTask, setIsPlannerTask] = useState(false);

  // Load events from the server when the component mounts
  useEffect(() => {
    let active = true;

    async function loadEvents() {
      try {
        const response = await fetch("/api/events", { cache: "no-store" });
        if (!response.ok) throw new Error("Could not load calendar events");

        const savedEvents: CalendarEvent[] = await response.json();
        if (active) {
          setEvents(savedEvents);
          setLoaded(true);
        }
      } catch (error) {
        console.error("Error loading events:", error);
        if (active) setError("Could not load calendar events.");
      }
    }

    void loadEvents();
    return () => { active = false; };
  }, []);

  // Reload calendar events after an API modification
  const refreshEvents = async () => {
    const response = await fetch("/api/events", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not refresh calendar events");
    const savedEvents: CalendarEvent[] = await response.json();
    setEvents(savedEvents);
  };

  // Save individual changes through the server API, rather than replacing every event
  const requestEvent = async (
    method: "POST" | "PATCH" | "DELETE",
    payload: Record<string, unknown>
  ) => {
    const response = await fetch("/api/events", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const details: { error?: string } = await response.json().catch(() => ({}));
      throw new Error(details.error ?? "Calendar operation failed");
    }
  };


  // Event handlers for FullCalendar
  const openNewEvent = (selection: DateSelectArg) => {
    if (!loaded || busy) return;
    setEditingId(null);
    setIsPlannerTask(false);
    setTitle("");
    setStart(toLocalDateTime(selection.start));
    setEnd(toLocalDateTime(selection.end));
    setAllDay(selection.allDay);
    setError("");
    setShowEditor(true);
    selection.view.calendar.unselect();
  };

  const openExistingEvent = (info: EventClickArg) => {
    if (!loaded || busy) return;
    const event = info.event;
    const linked = Boolean(event.extendedProps.taskId);
    if (!event.start) return;

    setEditingId(event.id);
    setIsPlannerTask(linked);
    // For linked sessions, edit the task title without the project prefix
    setTitle(linked ? event.extendedProps.taskTitle ?? event.title : event.title);
    setStart(toLocalDateTime(event.start));
    setEnd(toLocalDateTime(event.end ?? new Date(
      event.start.getTime() + (event.allDay ? 86400000 : 3600000)
    )));
    setAllDay(event.allDay);
    setError("");
    setShowEditor(true);
  };

  const saveEvent = async () => {
    if (busy || !loaded) return;
    if (!title.trim() || !start || !end) {
      setError("Please complete the title and dates.");
      return;
    }
    if (new Date(end) <= new Date(start)) {
      setError("End must be after start.");
      return;
    }
    if (isPlannerTask && allDay) {
      setError("Planner sessions cannot be all-day events.");
      return;
    }

    const updated = {
      id: editingId ?? crypto.randomUUID(),
      title: title.trim(),
      start,
      end,
      allDay,
    };

    setBusy(true);
    setError("");
    try {
      await requestEvent(editingId ? "PATCH" : "POST", updated);
      await refreshEvents();
      setShowEditor(false); // close editor modal
    } catch (error) {
      console.error(error);
      setError(error instanceof Error ? error.message : "Could not save event.");
    } finally {
      setBusy(false);
    }
  };

  const deleteEvent = async () => {
    if (!editingId || busy) return;
    const confirmed = window.confirm(
      isPlannerTask
        ? "Unschedule this task? The task will remain in Planner."
        : "Delete this event?"
    );
    if (!confirmed) return;

    setBusy(true);
    setError("");
    try {
      await requestEvent("DELETE", { id: editingId });
      await refreshEvents();
      setShowEditor(false);
    } catch (error) {
      console.error(error);
      setError(error instanceof Error ? error.message : "Could not delete event.");
    } finally {
      setBusy(false);
    }
  };

  // Save event movement/resizing; revert its position if the request fails
  const updateMovedEvent = async (event: EventApi, revert: () => void) => {
    if (busy || !loaded || !event.start) {
      revert();
      return;
    }
    const linked = Boolean(event.extendedProps.taskId);
    if (linked && event.allDay) {
      revert();
      setError("Planner sessions cannot be all-day events.");
      return;
    }

    const endDate = event.end ?? new Date(
      event.start.getTime() + (event.allDay ? 86400000 : 3600000)
    );
    const updated = {
      id: event.id,
      title: linked ? event.extendedProps.taskTitle ?? event.title : event.title,
      start: toLocalDateTime(event.start),
      end: toLocalDateTime(endDate),
      allDay: event.allDay,
    };

    setBusy(true);
    setError("");
    try {
      await requestEvent("PATCH", updated);
      await refreshEvents();
    } catch (error) {
      console.error(error);
      revert();
      setError(error instanceof Error ? error.message : "Could not move event.");
    } finally {
      setBusy(false);
    }
  };

  const moveEvent = (info: EventDropArg) => {
    void updateMovedEvent(info.event, info.revert);
  };

  // Infer resize argument type from the installed FullCalendar version
  const resizeEvent: NonNullable<
    React.ComponentProps<typeof FullCalendar>["eventResize"]
  > = (info) => {
    void updateMovedEvent(info.event, info.revert);
  };

  // JSX rendering of the component
  return (
    <div className="study-calendar">
      {error && <p role="alert" style={{ color: "#c0392b" }}>{error}</p>}
      {!loaded && <p>Loading calendar...</p>}

      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]} //features
        initialView="timeGridWeek"

        locale="en-gb"
        slotDuration="00:30:00"
        snapDuration="00:05:00"
        slotLabelFormat={{
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }}
        eventTimeFormat={{
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }}

        //navigation buttons and title
        headerToolbar={{
          left: "prev,next today",
          center: "title",
          right: "dayGridMonth,timeGridWeek,timeGridDay",
        }}
        firstDay={1} // week starts on Monday
        nowIndicator // show current time line
        selectable={loaded && !busy} // allow date selection
        editable={loaded && !busy} // allow event drag & drop and resizing
        height= "100%"
        expandRows={true}
        dayMaxEvents={true}
        events={events}
        select={openNewEvent}
        // event-driven callbacks : detects user interactions and then calls the handler function
        eventClick={openExistingEvent}
        eventDrop={moveEvent}
        eventResize={resizeEvent}
      />

      {/* Renders only if showEditor is true (modal for creating/editing events) */}
      {showEditor && (
        <div className="modal-backdrop">
          <div className="event-modal" role="dialog" aria-modal="true" aria-label="Event editor">
            <h2>{editingId ? "Edit event" : "New event"}</h2>

            {isPlannerTask && <p>Linked to a Planner task</p>}

            <label>
              Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title"
                disabled={busy}
              />
            </label>

            
            <label>
              Start
              <DateTimePicker
                value={start}
                onChange={setStart}
                disabled={busy}
                ariaLabel="Event start date and time"
              />
            </label>
            
            <label>
              End
              <DateTimePicker
                value={end}
                onChange={setEnd}
                disabled={busy}
                ariaLabel="Event end date and time"
              />
            </label> 

            {!isPlannerTask && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  disabled={busy}
                />
                All-day event
              </label>
            )}

            <div className="modal-actions">
              {editingId && (
                <button className="danger" onClick={() => void deleteEvent()} disabled={busy}>
                  {isPlannerTask ? "Unschedule" : "Delete"}
                </button>
              )}
              <button onClick={() => setShowEditor(false)} disabled={busy}>
                Cancel
              </button>
              <button className="primary" onClick={() => void saveEvent()} disabled={busy}>
                {busy ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
