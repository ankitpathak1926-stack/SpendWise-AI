"use client";

import React from "react";
import { CATEGORY_COLORS, formatINR } from "@/lib/format";
import type { Expense } from "@/lib/types";

interface DonutProps {
  expenses: Expense[];
}

export function CategoryDonutChart({ expenses }: DonutProps) {
  const totals: Record<string, number> = {};
  for (const exp of expenses) {
    totals[exp.category] = (totals[exp.category] || 0) + Number(exp.amount);
  }
  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((acc, [, v]) => acc + v, 0);

  if (total <= 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-400">
        No expenses in this date range yet.
      </div>
    );
  }

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
          {entries.map(([cat, amt]) => {
            const fraction = amt / total;
            const dash = fraction * circumference;
            const strokeDasharray = `${dash} ${circumference - dash}`;
            const strokeDashoffset = -offset;
            offset += dash;
            return (
              <circle
                key={cat}
                cx="90"
                cy="90"
                r={radius}
                fill="transparent"
                stroke={CATEGORY_COLORS[cat] || "#64748b"}
                strokeWidth="24"
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-300"
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
            Total
          </span>
          <span className="text-base font-bold text-slate-900 tabular-nums">
            {formatINR(total)}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2 max-h-48 overflow-y-auto pr-1">
        {entries.map(([cat, amt]) => {
          const pct = Math.round((amt / total) * 100);
          return (
            <div key={cat} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: CATEGORY_COLORS[cat] || "#64748b" }}
                />
                <span className="font-medium text-slate-700 truncate">{cat}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="font-semibold text-slate-900">{formatINR(amt)}</span>
                <span className="text-slate-400 w-8 text-right">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface TrendBarChartProps {
  expenses: Expense[];
}

export function MonthlyTrendChart({ expenses }: TrendBarChartProps) {
  const byMonth: Record<string, { personal: number; group: number }> = {};
  for (const exp of expenses) {
    const ym = exp.date.slice(0, 7);
    if (!byMonth[ym]) byMonth[ym] = { personal: 0, group: 0 };
    if (exp.group_id) {
      byMonth[ym].group += Number(exp.amount);
    } else {
      byMonth[ym].personal += Number(exp.amount);
    }
  }

  const months = Object.keys(byMonth).sort().slice(-6);
  if (months.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-400">
        Add expenses to visualize monthly spending trends.
      </div>
    );
  }

  const maxVal = Math.max(
    ...months.map((m) => byMonth[m].personal + byMonth[m].group),
    100
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 text-xs">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Personal
        </span>
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="w-2.5 h-2.5 rounded bg-indigo-500" /> Flatmate / Group
        </span>
      </div>

      <div className="h-44 flex items-end gap-3 pt-4">
        {months.map((ym) => {
          const p = byMonth[ym].personal;
          const g = byMonth[ym].group;
          const total = p + g;
          const pPct = Math.round((p / maxVal) * 100);
          const gPct = Math.round((g / maxVal) * 100);
          const label = new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", {
            month: "short",
          });
          return (
            <div key={ym} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
              <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                {formatINR(total)}
              </span>
              <div className="w-full max-w-[44px] h-28 bg-slate-100 rounded-xl overflow-hidden flex flex-col justify-end p-0.5">
                {g > 0 && (
                  <div
                    className="w-full bg-indigo-500 rounded-t-lg transition-all duration-300"
                    style={{ height: `${Math.max(gPct, 4)}%` }}
                    title={`Group: ${formatINR(g)}`}
                  />
                )}
                {p > 0 && (
                  <div
                    className={`w-full bg-emerald-500 transition-all duration-300 ${
                      g > 0 ? "rounded-b-lg" : "rounded-lg"
                    }`}
                    style={{ height: `${Math.max(pPct, 4)}%` }}
                    title={`Personal: ${formatINR(p)}`}
                  />
                )}
              </div>
              <span className="text-xs font-medium text-slate-600">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
