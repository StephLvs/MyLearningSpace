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
  EventChangeArg,
} from "@fullcalendar/core";
import "./studyCalendar.css";

// Event's data structure
// -----------------------------------------------------------------
type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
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

  // is the component loaded (to avoid saving to localStorage before loading)
  const [loaded, setLoaded] = useState(false);

  // current event being updated (null if creating a new one)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  // Load events from the server when the component mounts
  useEffect(() => {
    let active = true;

    async function loadEvents() {
      try {
        const response = await fetch("/api/events", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Could not load calendar events");
        }

        const savedEvents: CalendarEvent[] =
          await response.json();

        if (active) {
          setEvents(savedEvents);
          setLoaded(true);
        }
      } catch (error) {
        console.error("Error loading events:", error);
      } 
    }

    loadEvents();

    return () => {
      active = false;
    };
  }, []);



  // Save events to the server whenever they change (after initial load)
  useEffect(() => {
    if (!loaded) return;

    async function saveEvents() {
      try {
        const response = await fetch("/api/events", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(events),
        });

        if (!response.ok) {
          throw new Error("Could not save calendar events");
        }
      } catch (error) {
        console.error(error);
        alert("Calendar changes could not be saved.");
      }
    }

    saveEvents();
  }, [events, loaded]);


  // Event handlers for FullCalendar
  const openNewEvent = (selection: DateSelectArg) => {
    setEditingId(null);
    setTitle("");
    setStart(toLocalDateTime(selection.start));
    setEnd(toLocalDateTime(selection.end));
    setAllDay(selection.allDay);
    setShowEditor(true);
    selection.view.calendar.unselect();
  };

  const openExistingEvent = (info: EventClickArg) => {
    if (info.event.id.startsWith("task-")) {
      alert("Edit this scheduled session from the Planner.");
      return;
    }
    setEditingId(info.event.id);
    setTitle(info.event.title);
    setStart(toLocalDateTime(info.event.start!));
    setEnd(
      toLocalDateTime(
        info.event.end ??
        new Date(
          info.event.start!.getTime() +
          (info.event.allDay ? 86400000 : 3600000)
        )
      )
      );
    setAllDay(info.event.allDay);
    setShowEditor(true);
  };

  const saveEvent = () => {
    if (!title.trim() || !start || !end) {
      alert("Please complete the title and dates.");
      return;
    }

    if (new Date(end) <= new Date(start)) {
      alert("End must be after start.");
      return;
    }

    const updated: CalendarEvent = {
      id: editingId ?? crypto.randomUUID(),
      title: title.trim(),
      start,
      end,
      allDay,
    };

    setEvents((previous) => 
      editingId
        ? previous.map((event) => // update existing event
            event.id === editingId ? updated : event
          )
        : [...previous, updated] // add new event
    );

    setShowEditor(false); // close editor modal
  };

  const deleteEvent = () => {
    if (!editingId) return;

    setEvents((previous) => 
      previous.filter((event) => event.id !== editingId)
    );
    setShowEditor(false);
  };

  const moveEvent = (info: EventChangeArg) => { 
    setEvents((previous) =>
      previous.map((event) =>
        event.id === info.event.id
          ? {
              ...event, // copy existing event data
              start: toLocalDateTime(info.event.start!),
              end: info.event.end
                ? toLocalDateTime(info.event.end)
                : toLocalDateTime(info.event.start!),
              allDay: info.event.allDay,
            }
          : event
      )
    );
  };

  // JSX rendering of the component
  return (
    <div className="study-calendar">
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]} //features
        initialView="timeGridWeek"

        //navigation buttons and title
        headerToolbar={{ 
          left: "prev,next today",
          center: "title",
          right: "dayGridMonth,timeGridWeek,timeGridDay",
        }}
        firstDay={1} // week starts on Monday
        nowIndicator // show current time line
        selectable // allow date selection
        editable // allow event drag & drop and resizing
        height="auto"
        events={events}
        select={openNewEvent}
        // event-driven callbacks : detects user interactions and then calls the handler function
        eventClick={openExistingEvent}
        eventChange={moveEvent}
        eventResize={moveEvent}
      />
      
      {/* Renders only if showEditor is true (modal for creating/editing events) */}
      {showEditor && (
        <div className="modal-backdrop">
          <div className="event-modal" role="dialog" aria-modal="true">
            <h2>{editingId ? "Edit event" : "New event"}</h2>

            <label>
              Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title"
              />
            </label>

            <label>
              Start
              <input
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>

            <label>
              End
              <input
                type="datetime-local"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
              />
              All-day event
            </label>

            <div className="modal-actions">
              {editingId && (
                <button className="danger" onClick={deleteEvent}>
                  Delete
                </button>
              )}

              <button onClick={() => setShowEditor(false)}>
                Cancel
              </button>

              <button className="primary" onClick={saveEvent}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

