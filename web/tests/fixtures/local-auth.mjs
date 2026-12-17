// Local-only smoke fixture. Never accepts real credentials or contacts Supabase.
import { createServer } from "node:http";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "sample@example.test",
};
const showcase = process.env.HOMEBASE_SHOWCASE === "1";
const profile = {
  username: showcase ? "Alex Morgan" : "Sample",
  email: user.email,
};
const now = new Date();
function day(offset = 0) {
  return new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset),
  )
    .toISOString()
    .slice(0, 10);
}
const tasks = showcase
  ? [
      "Review the launch checklist",
      "Pick up groceries",
      "Book train tickets",
      "Morning workout",
    ].map((title, i) => ({
      title,
      id: i + 1,
      user_id: user.id,
      priority: i + 1,
      completed: i === 3,
      task_date: day(),
      created_at: now.toISOString(),
    }))
  : [];
const records = {
  goal_progress: [],
  goals: showcase
    ? [
        {
          id: 1,
          category: "Personal",
          goal_title: "Read 25 books",
          curr_num_value: 16,
          goal_num_val: 25,
          year: now.getFullYear(),
        },
      ]
    : [],
  workspace_entries: showcase
    ? [
        ...["Team check-in", "Lunch with Sam", "Design review"].map(
          (title, i) => ({
            title,
            day: day(1),
            section: "calendar",
            starts_at: ["09:30", "12:00", "15:30"][i],
          }),
        ),
        ...["Weekend travel journal", "Kitchen renovation"].map((title) => ({
          title,
          section: "ideas",
        })),
        ...["Applied", "Interview", "Offer", "Applied", "Saved"].map(
          (stage, i) => ({
            title: "Sample role " + (i + 1),
            stage,
            section: "career",
          }),
        ),
        { title: "Wordle", section: "games", day: day() },
      ].map((e, i) => ({ ...e, id: i + 1, details: "" }))
    : [],
  transactions: showcase
    ? Array.from({ length: now.getDate() }, (_, i) => ({
        date: day(-i),
        amount: ((i * 127) % 161) + 13.45,
      }))
    : [],
  health_daily_logs: showcase
    ? [0, -1, -3, -4, -6].map((n) => ({ log_date: day(n) }))
    : [],
};
let nextId = 100;
createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  let raw = "";
  for await (const part of req) raw += part;
  const input = raw ? JSON.parse(raw) : {};
  res.setHeader("Content-Type", "application/json");
  const send = (value) => res.end(JSON.stringify(value));
  if (path === "/auth/v1/token") {
    if (input.email !== user.email && input.refresh_token !== "demo-refresh") {
      res.statusCode = 400;
      return send({});
    }
    return send({
      user,
      access_token: "demo-access",
      refresh_token: "demo-refresh",
      expires_in: 900,
    });
  }
  if (req.headers.authorization !== "Bearer demo-access") {
    res.statusCode = 401;
    return send({});
  }
  if (path === "/auth/v1/user") return send(user);
  if (path === "/auth/v1/logout") return send({});
  if (path === "/rest/v1/users") {
    if (req.method === "POST") Object.assign(profile, input);
    return send([profile]);
  }
  const params = new URL(req.url, "http://localhost").searchParams;
  const rows = records[path.split("/").at(-1)];
  const id = Number(params.get("id")?.slice(3));
  if (path === "/rest/v1/rpc/move_todos") {
    for (const change of input.changes) {
      const task = tasks.find((t) => t.id === change.id);
      if (task) Object.assign(task, change);
    }
    return send(null);
  }
  if (Array.isArray(rows)) {
    if (path === "/rest/v1/goals" && req.method === "GET") {
      return send(
        rows.filter(
          (row) =>
            !params.has("category") ||
            params.get("category") === "eq." + row.category,
        ),
      );
    }
    if (path === "/rest/v1/goal_progress") {
      if (req.method === "GET")
        return send(
          rows
            .filter((row) => row.id > Number(params.get("id")?.slice(3) ?? 0))
            .reverse(),
        );
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    if (path === "/rest/v1/workspace_entries" && req.method !== "GET") {
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (req.method === "DELETE" && params.get("section") === "eq.games") {
        const index = rows.findIndex(
          (r) =>
            r.section === "games" &&
            "eq." + r.title === params.get("title") &&
            "eq." + r.day === params.get("day"),
        );
        if (index >= 0) rows.splice(index, 1);
        return send([]);
      }
      if (
        input.section === "games" &&
        rows.some((r) => r.title === input.title && r.day === input.day)
      ) {
        res.statusCode = 409;
        return send({ code: "23505" });
      }
    }
    if (req.method === "POST") {
      const row = { ...input, id: nextId++ };
      rows.unshift(row);
      return send({ id: row.id });
    }
    if (req.method === "DELETE" || req.method === "PATCH") {
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) {
        res.statusCode = 404;
        return send({});
      }
      if (req.method === "DELETE") rows.splice(i, 1);
      else Object.assign(rows[i], input);
      return send({ id });
    }
    return send(
      rows.filter(
        (r) =>
          !params.has("section") || params.get("section") === "eq." + r.section,
      ),
    );
  }
  if (path === "/rest/v1/todos") {
    if (req.method === "POST") {
      if (input.title === "Rejected sample") {
        res.statusCode = 400;
        return send({ message: "fixture rejection" });
      }
      tasks.push({
        ...input,
        id: tasks.length + 1,
        created_at: new Date().toISOString(),
      });
      return send({ id: tasks.length });
    }
    if (req.method === "PATCH" && tasks.length) {
      Object.assign(tasks.find((t) => t.id === id) ?? tasks[0], input);
      return send({ id: 1 });
    }
    return send(tasks);
  }
  return send([]);
}).listen(38471, "127.0.0.1", () =>
  console.log("Synthetic auth fixture ready"),
);
