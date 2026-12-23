"use client";

import React, { useEffect, useState } from "react";
import { X, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { CATEGORIES, PAYMENT_MODES, type Expense } from "@/lib/types";

interface ExpenseModalProps {
  open: boolean;
  editingExpense: Expense | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function ExpenseModal({
  open,
  editingExpense,
  onClose,
  onSaved,
}: ExpenseModalProps) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [category, setCategory] = useState<string>("Food");
  const [categoryManuallySet, setCategoryManuallySet] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState<string>("UPI");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (editingExpense) {
      setAmount(String(editingExpense.amount));
      setNote(editingExpense.note);
      setCategory(editingExpense.category);
      setCategoryManuallySet(true);
      setDate(editingExpense.date);
      setPaymentMode(editingExpense.payment_mode || "UPI");
    } else {
      setAmount("");
      setNote("");
      setCategory("Food");
      setCategoryManuallySet(false);
      setDate(todayISO());
      setPaymentMode("UPI");
    }
    setError("");
  }, [editingExpense, open]);

  // Live auto-categorization as user types note
  useEffect(() => {
    if (!open || categoryManuallySet || note.trim().length < 3) return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ category: string }>(
          `/api/expenses/auto-categorize?note=${encodeURIComponent(note)}`
        );
        if (res.category) setCategory(res.category);
      } catch {
        // Ignore auto-categorize lookup error
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [note, categoryManuallySet, open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = {
        amount: Number(amount),
        note,
        category,
        date,
        payment_mode: paymentMode,
        split_type: "personal",
      };
      if (editingExpense) {
        await apiFetch(`/api/expenses/${editingExpense.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/expenses", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save expense");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {editingExpense ? "Edit Expense" : "Log Personal Expense"}
            </h3>
            <p className="text-xs text-slate-500">
              Category auto-detects from your description
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="250"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Note / Merchant
            </label>
            <input
              type="text"
              required
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Blinkit milk & veggies, Metro ride, Chai"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Category
              </label>
              {!categoryManuallySet && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                  <Sparkles className="w-3 h-3" /> Auto-suggested
                </span>
              )}
            </div>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setCategoryManuallySet(true);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Payment Mode
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMode(mode)}
                  className={`py-2 rounded-xl text-xs font-semibold border transition ${
                    paymentMode === mode
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm"
            >
              {saving ? "Saving..." : editingExpense ? "Update" : "Save Expense"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
