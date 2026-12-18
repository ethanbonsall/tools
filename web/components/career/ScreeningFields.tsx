import type { QaItem } from "@/lib/career";
import { invalidNumber, screening, setAnswer } from "@/lib/screening";
import s from "@/styles/career.module.css";

export function ScreeningFields({
  items,
  onChange,
}: {
  items: QaItem[];
  onChange: (next: QaItem[]) => void;
}) {
  const answered = screening.filter((f) =>
    items.some((q) => q.id === f.id && q.answer.trim()),
  ).length;
  return (
    <>
      <small className={s.note}>
        {answered} of {screening.length} answered · Leave anything uncertain
        blank for review.
      </small>
      <div className={s.formGrid}>
        {screening.map((field) => {
          const value = items.find((q) => q.id === field.id)?.answer ?? "";
          const update = (next: string) =>
            onChange(setAnswer(items, field, next));
          const invalid = invalidNumber(field, value);
          return (
            <label className={s.field} key={field.id}>
              {field.question}
              {field.kind ? (
                <input
                  type={field.kind === "date" ? "date" : "number"}
                  min={field.kind === "date" ? undefined : 0}
                  max={field.kind === "percent" ? 100 : undefined}
                  placeholder={
                    field.kind === "percent" ? "0–100" : "Annual amount"
                  }
                  value={value}
                  aria-invalid={invalid}
                  onChange={(e) => update(e.target.value)}
                />
              ) : (
                <select value={value} onChange={(e) => update(e.target.value)}>
                  <option value="">Unanswered</option>
                  {(field.options ?? ["Yes", "No"]).map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              )}
              {invalid && (
                <span role="alert">
                  {field.kind === "percent"
                    ? "Enter a whole percentage from 0 to 100."
                    : "Enter a nonnegative whole dollar amount."}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </>
  );
}
