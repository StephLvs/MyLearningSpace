
import { useEffect, useRef } from "react";
import flatpickr from "flatpickr";
import "flatpickr/dist/flatpickr.min.css";

type Props = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
};

// Convert Date object to local ISO format for SQLite
// -----------------------------------------------------------------
function toLocalDateTime(date: Date) {
  const offset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - offset)
    .toISOString()
    .slice(0, 16);
}

// Date and time picker with European formatting
// -----------------------------------------------------------------
export default function DateTimePicker({
  value,
  onChange,
  disabled = false,
  ariaLabel = "Select date and time",
}: Props) {

  const inputRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<ReturnType<typeof flatpickr> | null>(null);
  const onChangeRef = useRef(onChange);

  onChangeRef.current = onChange;

  useEffect(() => {
    if (!inputRef.current) return;

    const picker = flatpickr(inputRef.current, {
      enableTime: true,
      time_24hr: true,
      minuteIncrement: 5,
      dateFormat: "Y-m-d H:i",
      altInput: true,
      altFormat: "d/m/Y H:i",
      disableMobile: true,
      defaultDate: value
        ? value.replace("T", " ")
        : undefined,
      onChange: (dates) => {
        if (dates[0]) {
          onChangeRef.current(toLocalDateTime(dates[0]));
        }
      },
    });

    pickerRef.current = picker;

    return () => {
      picker.destroy();
      pickerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const picker = pickerRef.current;
    if (!picker) return;

    if (value) {
      picker.setDate(
        value.replace("T", " "),
        false,
        "Y-m-d H:i"
      );
    } else {
      picker.clear(false);
    }
  }, [value]);

  useEffect(() => {
    const picker = pickerRef.current;
    if (!picker) return;

    picker.input.disabled = disabled;

    if (picker.altInput) {
      picker.altInput.disabled = disabled;
      picker.altInput.setAttribute("aria-label", ariaLabel);
    }
  }, [disabled, ariaLabel]);

  return (
    <input
      ref={inputRef}
      type="text"
      aria-label={ariaLabel}
      placeholder="DD/MM/YYYY HH:mm"
    />
  );
}
