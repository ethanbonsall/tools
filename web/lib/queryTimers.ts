import { timeoutManager } from "@tanstack/react-query";

// A browser timer over 2^31-1 ms can fire immediately. Split long GC timers.
if (typeof window !== "undefined") {
  const timers = new Map<number, number>();
  let sequence = 0;
  timeoutManager.setTimeoutProvider<number>({
    setTimeout(callback, delay) {
      const id = ++sequence;
      const until = Date.now() + delay;
      function arm(ms: number) {
        timers.set(id, window.setTimeout(() => {
          const rest = until - Date.now();
          if (rest > 0) return arm(rest);
          timers.delete(id);
          callback();
        }, Math.min(ms, 2147483647)));
      }
      arm(delay);
      return id;
    },
    clearTimeout(id) {
      if (id === undefined) return;
      window.clearTimeout(timers.get(id));
      timers.delete(id);
    },
    setInterval: (callback, delay) => window.setInterval(callback, delay),
    clearInterval: id => window.clearInterval(id),
  });
}
