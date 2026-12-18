export const limits = {
  members: 30,
  expenses: 500,
  activities: 200,
  repayments: 10000,
  amount: 100_000_000,
  title: 80,
  name: 40,
  note: 120,
} as const;

export function today() {
  const date = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

const dayFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "short",
  day: "numeric",
  weekday: "short",
  timeZone: "UTC",
});
export function dayLabel(value: string) {
  return isDay(value) ? dayFormatter.format(new Date(value + "T00:00:00Z")) : value;
}

function halfWidth(value: string) {
  return value
    .trim()
    .replace(/[０-９，．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/^￥/, "¥");
}

export function parseYen(text: string): number | null {
  const input = halfWidth(text)
    .replace(/^¥\s*/, "")
    .replace(/\s*円$/, "");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(input)) return null;
  const n = Number(input.replaceAll(",", ""));
  return n >= 1 && n <= limits.amount && Number.isSafeInteger(n) ? n : null;
}

export function parsePercent(text: string) {
  const input = halfWidth(text);
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(input) || Number(input) > 100) return null;
  return Math.round(Number(input) * 100);
}

export function sameName(a: string, b: string) {
  return a.trim().normalize("NFKC").toLowerCase() === b.trim().normalize("NFKC").toLowerCase();
}
