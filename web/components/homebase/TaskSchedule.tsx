type ScheduleProps = {
  backlog: boolean;
  date: string;
  due: string;
  onPlacement: (backlog: boolean) => void;
  onDate: (value: string) => void;
  onDue: (value: string) => void;
};

export function TaskSchedule({
  backlog,
  date,
  due,
  onPlacement,
  onDate,
  onDue,
}: ScheduleProps) {
  return (
    <div className="task-schedule" data-backlog={backlog}>
      <div
        className="task-switch"
        role="radiogroup"
        aria-label="Task placement"
      >
        {["Scheduled", "Backlog"].map((label, index) => (
          <label key={label}>
            <input
              type="radio"
              name="placement"
              value={label}
              checked={backlog === (index === 1)}
              onChange={() => onPlacement(index === 1)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <div className="task-fields">
        <div className="task-start" inert={backlog}>
          <label>
            Task date
            <input
              type="date"
              required={!backlog}
              disabled={backlog}
              min="1900-01-01"
              max="2100-12-31"
              value={date}
              onChange={(e) => onDate(e.target.value)}
            />
          </label>
        </div>
        <label>
          Due date
          <input
            type="date"
            min="1900-01-01"
            max="2100-12-31"
            value={due}
            onChange={(e) => onDue(e.target.value)}
          />
        </label>
      </div>
    </div>
  );
}
