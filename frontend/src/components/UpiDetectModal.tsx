"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Smartphone, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { CATEGORIES, type Group, type UpiDetectedItem } from "@/lib/types";

interface UpiDetectModalProps {
  open: boolean;
  groups: Group[];
  onClose: () => void;
  onImported: () => void;
}

export default function UpiDetectModal({
  open,
  groups,
  onClose,
  onImported,
}: UpiDetectModalProps) {
  const [items, setItems] = useState<(UpiDetectedItem & { selected: boolean; group_id: number | null })[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    apiFetch<{ detected: UpiDetectedItem[]; notice: string }>("/api/upi/simulate-detect", {
      method: "POST",
    })
      .then((res) => {
        setItems(
          res.detected.map((d) => ({
            ...d,
            selected: true,
            group_id: null,
          }))
        );
        setNotice(res.notice);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to scan UPI feed"))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const handleImport = async () => {
    const selected = items.filter((i) => i.selected);
    if (selected.length === 0) return;
    setImporting(true);
    setError("");
    try {
      await apiFetch("/api/upi/import", {
        method: "POST",
        body: JSON.stringify({
          items: selected.map((s) => ({
            amount: s.amount,
            category: s.category,
            date: s.date,
            note: s.note,
            payment_mode: "UPI",
            group_id: s.group_id,
          })),
        }),
      });
      onImported();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import UPI items");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl p-6 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Auto-Detect UPI Transactions
              </h3>
              <p className="text-xs text-slate-500">
                {notice || "Review auto-categorized UPI spends before importing"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Scanning recent UPI notifications...
          </div>
        ) : (
          <div className="space-y-2.5 overflow-y-auto pr-1 flex-1">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className={`p-3.5 rounded-2xl border transition ${
                  item.selected
                    ? "border-emerald-300 bg-emerald-50/40"
                    : "border-slate-200 bg-slate-50 opacity-70"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-start gap-3 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, selected: checked } : row))
                        );
                      }}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.note}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.date} &middot; {item.upi_ref}
                      </p>
                    </div>
                  </label>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-900 tabular-nums mr-1">
                      {formatINR(item.amount)}
                    </span>
                    <select
                      value={item.category}
                      onChange={(e) => {
                        const val = e.target.value;
                        setItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, category: val } : row))
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={item.group_id ?? ""}
                      onChange={(e) => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        setItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, group_id: val } : row))
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium"
                    >
                      <option value="">Personal</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          Split in {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="text-xs text-slate-500">
            {items.filter((i) => i.selected).length} selected
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || items.filter((i) => i.selected).length === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
            >
              <CheckCircle2 className="w-4 h-4" />
              {importing ? "Importing..." : "Import Selected Spends"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
