import { useState, useEffect } from "react";
import { dateKey } from "./workspace";

export function useToday() {
  const [today, setToday] = useState(dateKey);
  useEffect(() => {
    const next = new Date();
    next.setHours(24, 0, 0, 0);
    const refresh = () => setToday(dateKey());
    const timer = window.setTimeout(refresh, next.getTime() - Date.now() + 50);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [today]);
  return today;
}
