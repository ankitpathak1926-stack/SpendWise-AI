"use client";

import React, { useState } from "react";
import { BellRing, CalendarClock, Plus, Save, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR, todayISO } from "@/lib/format";
import { CATEGORIES, PAYMENT_MODES, type Expense, type Group, type RecurringRule } from "@/lib/types";

interface BudgetsRecurringViewProps {
  budgets: Record<string, number>;
  expenses: Expense[];
  recurring: RecurringRule[];
  groups: Group[];
  onRefresh: () => Promise<void>;
}

export default function BudgetsRecurringView({
  budgets,
  expenses,
  recurring,
  groups,
  onRefresh,
}: BudgetsRecurringViewProps) {
  const [draftBudgets, setDraftBudgets] = useState<Record<string, number>>(budgets);
  const [savingBudgets, setSavingBudgets] = useState(false);

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Utilities");
  const [paymentMode, setPaymentMode] = useState("UPI");
  const [frequency, setFrequency] = useState<"weekly" | "monthly" | "yearly">("monthly");
  const [nextDueDate, setNextDueDate] = useState(todayISO());
  const [groupId, setGroupId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const currentYm = new Date().toISOString().slice(0, 7);
  const spentByCategory: Record<string, number> = {};
  for (const exp of expenses) {
    if (exp.date.startsWith(currentYm)) {
      spentByCategory[exp.category] = (spentByCategory[exp.category] || 0) + Number(exp.amount);
    }
  }

  const handleSaveBudgets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBudgets(true);
    setMessage("");
    try {
      await apiFetch("/api/budgets", {
        method: "PUT",
        body: JSON.stringify({ budgets: draftBudgets }),
      });
      await onRefresh();
      setMessage("Monthly category budgets saved!");
    } finally {
      setSavingBudgets(false);
    }
  };

  const handleAddRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await apiFetch("/api/recurring", {
        method: "POST",
        body: JSON.stringify({
          title,
          amount: Number(amount),
          category,
          payment_mode: paymentMode,
          frequency,
          next_due_date: nextDueDate,
          group_id: groupId ? Number(groupId) : null,
        }),
      });
      setTitle("");
      setAmount("");
      await onRefresh();
      setMessage("Recurring bill reminder added!");
    } finally {
      setBusy(false);
    }
  };

  const handlePostRecurring = async (id: number) => {
    setBusy(true);
    try {
      await apiFetch(`/api/recurring/${id}/post`, { method: "POST" });
      await onRefresh();
      setMessage("Recurring bill logged and next due date updated!");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRecurring = async (id: number) => {
    await apiFetch(`/api/recurring/${id}`, { method: "DELETE" });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {message && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium px-4 py-2.5 rounded-2xl">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Category Budgets */}
        <form
          onSubmit={handleSaveBudgets}
          className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Monthly Category Budgets</h3>
              <p className="text-xs text-slate-500">
                Track this month&apos;s spend against your category caps
              </p>
            </div>
            <button
              type="submit"
              disabled={savingBudgets}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Save className="w-3.5 h-3.5" />
              {savingBudgets ? "Saving..." : "Save Caps"}
            </button>
          </div>

          <div className="space-y-3.5">
            {CATEGORIES.map((cat) => {
              const limit = draftBudgets[cat] ?? budgets[cat] ?? 0;
              const spent = spentByCategory[cat] || 0;
              const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
              const barColor =
                limit > 0 && spent >= limit
                  ? "bg-red-500"
                  : limit > 0 && spent >= limit * 0.75
                  ? "bg-amber-500"
                  : "bg-emerald-500";
              return (
                <div key={cat} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-slate-800">{cat}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 tabular-nums">
                        {formatINR(spent)} /
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={limit}
                        onChange={(e) =>
                          setDraftBudgets((prev) => ({
                            ...prev,
                            [cat]: Number(e.target.value || 0),
                          }))
                        }
                        className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 text-right font-semibold tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </form>

        {/* Recurring Bills & Reminders */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-emerald-600" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Recurring Expenses &amp; Reminders
                </h3>
                <p className="text-xs text-slate-500">
                  Rent, WiFi, Maid, &amp; Subscriptions — post due bills in 1 click
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {recurring.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No recurring rules added yet.
                </p>
              ) : (
                recurring.map((r) => (
                  <div
                    key={r.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                      r.is_due
                        ? "border-amber-300 bg-amber-50/70"
                        : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{r.title}</span>
                        {r.is_due && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                            <BellRing className="w-3 h-3" /> Due
                          </span>
                        )}
                        {r.group_id && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                            Shared
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {formatINR(r.amount)} &middot; {r.category} &middot; {r.frequency} &middot;
                        Next: {r.next_due_date}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handlePostRecurring(r.id)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        Post Now
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRecurring(r.id)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <form
            onSubmit={handleAddRecurring}
            className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-3.5"
          >
            <h4 className="text-sm font-bold text-slate-900">Add Recurring Bill / Subscription</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title (e.g. Flat Rent, Maid, WiFi)"
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount (₹)"
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as "weekly" | "monthly" | "yearly")
                }
                className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
              <input
                type="date"
                required
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="">Personal Recurring Expense</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Shared in {g.name} (split equally)
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" /> Add Reminder
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
