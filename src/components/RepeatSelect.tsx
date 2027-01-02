import type {
  RepeatFrequency
} from "../lib/recurring";

// Repeat selection properties
// -----------------------------------------------------------------
type Props = {
  value: RepeatFrequency;
  onChange: (value: RepeatFrequency) => void;
  disabled?: boolean;
};

// Reusable recurrence dropdown
// -----------------------------------------------------------------
export default function RepeatSelect({
  value,
  onChange,
  disabled,
}: Props) {
  return (
    <select
      aria-label="Repeat frequency"
      value={value}
      disabled={disabled}
      onChange={(event) =>
        onChange(event.target.value as RepeatFrequency)
      }
    >
      <option value="none">Does not repeat</option>
      <option value="daily">Every day</option>
      <option value="weekdays">Every weekday</option>
      <option value="weekly">Every week</option>
      <option value="biweekly">Every two weeks</option>
      <option value="monthly">Every month</option>
      <option value="yearly">Every year</option>
    </select>
  );
}