export function formatINR(value: number): string {
  const num = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getMonthRange(date = new Date()): { start: string; end: string } {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const lastDay = new Date(y, date.getMonth() + 1, 0).getDate();
  return {
    start: `${y}-${m}-01`,
    end: `${y}-${m}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function getWeekRange(date = new Date()): { start: string; end: string } {
  const end = date.toISOString().slice(0, 10);
  const startD = new Date(date);
  startD.setDate(startD.getDate() - 6);
  return { start: startD.toISOString().slice(0, 10), end };
}

export function getLast30Range(date = new Date()): { start: string; end: string } {
  const end = date.toISOString().slice(0, 10);
  const startD = new Date(date);
  startD.setDate(startD.getDate() - 29);
  return { start: startD.toISOString().slice(0, 10), end };
}

export const CATEGORY_COLORS: Record<string, string> = {
  Food: "#f97316",
  Groceries: "#10b981",
  Travel: "#3b82f6",
  Rent: "#6366f1",
  Utilities: "#06b6d4",
  Entertainment: "#ec4899",
  Shopping: "#eab308",
  Health: "#ef4444",
  Other: "#64748b",
};
