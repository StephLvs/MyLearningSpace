
import { useEffect, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type {
  DateSelectArg,
  EventClickArg,
  EventChangeArg,
} from "@fullcalendar/core";
import "./StudyCalendar.css";

type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
};

const STORAGE_KEY = "personal-workspace-events";

const toLocalDateTime = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset)
    .toISOString()
    .slice(0, 16);
};

export default function StudyCalendar() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setEvents(JSON.parse(saved));
    } catch {
      console.error("Could not load saved calendar events.");
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    }
  }, [events, loaded]);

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
        ? previous.map((event) =>
            event.id === editingId ? updated : event
          )
        : [...previous, updated]
    );

    setShowEditor(false);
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
              ...event,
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

  return (
    <div className="study-calendar">
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView="timeGridWeek"
        headerToolbar={{
          left: "prev,next today",
          center: "title",
          right: "dayGridMonth,timeGridWeek,timeGridDay",
        }}
        firstDay={1}
        nowIndicator
        selectable
        editable
        height="auto"
        events={events}
        select={openNewEvent}
        eventClick={openExistingEvent}
        eventChange={moveEvent}
        eventResize={moveEvent}
      />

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
