import type { BankTransaction } from "./plaidServer";

// Wallet statement exports use US dates and signed USD amounts.
export function appleStatement(input: string): BankTransaction[] {
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false;
  const source = input.replace(/^\uFEFF/, "") + "\n";
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') {
      if (quoted && source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(field.trim());
      field = "";
      if (c === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else field += c;
  }
  if (quoted || rows.length < 2) throw Error("Invalid statement");
  const headers = rows.shift()!.map((h) => h.toLowerCase());
  return rows
    .map((fields) => {
      const get = (key: string) => fields[headers.indexOf(key)] || "";
      const name = get("merchant") || get("description");
      const amount = get("amount (usd)");
      const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(
        get("transaction date"),
      );
      if (
        !parts ||
        !name ||
        fields.length !== headers.length ||
        !/^-?\d+(?:\.\d{1,2})?$/.test(amount) ||
        !Number.isSafeInteger(Math.round(Number(amount) * 100))
      )
        throw Error("Invalid row");
      const date = [
        parts[3],
        parts[1].padStart(2, "0"),
        parts[2].padStart(2, "0"),
      ].join("-");
      if (new Date(date).toISOString().slice(0, 10) !== date)
        throw Error("Invalid date");
      const category = get("category");
      const kind = get("type");
      return {
        date,
        name,
        amount: Number(amount),
        currency: "USD",
        pending: false,
        account: "Apple Card",
        ...(category ? { category } : {}),
        ...(kind ? { kind } : {}),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
