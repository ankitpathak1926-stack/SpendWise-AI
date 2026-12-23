"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  History,
  Plus,
  Receipt,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR, todayISO } from "@/lib/format";
import { CATEGORIES, PAYMENT_MODES, type Group, type SimplifiedTransfer } from "@/lib/types";

interface FlatmateViewProps {
  groups: Group[];
  onRefresh: () => Promise<void>;
}

interface ItemizedLine {
  id: string;
  name: string;
  amount: string;
  member_ids: number[];
}

export default function FlatmateView({ groups, onRefresh }: FlatmateViewProps) {
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(
    groups[0]?.id ?? null
  );
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [activeUpiTransfer, setActiveUpiTransfer] = useState<SimplifiedTransfer | null>(null);

  // Create Group form
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");
  const [newGroupMembers, setNewGroupMembers] = useState("Aman, Priya, Sahil, Neha");

  // Add Member form
  const [memberName, setMemberName] = useState("");
  const [memberUpi, setMemberUpi] = useState("");

  // Shared Expense form
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [category, setCategory] = useState("Groceries");
  const [date, setDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState("UPI");
  const [paidById, setPaidById] = useState<number>(0);
  const [splitType, setSplitType] = useState<"equal" | "percentage" | "custom" | "itemized">("equal");
  const [equalParticipantIds, setEqualParticipantIds] = useState<number[]>([]);
  const [percentages, setPercentages] = useState<Record<number, string>>({});
  const [customAmounts, setCustomAmounts] = useState<Record<number, string>>({});
  const [itemLines, setItemLines] = useState<ItemizedLine[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (groups.length > 0 && !groups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || groups[0] || null,
    [groups, selectedGroupId]
  );

  // Initialize split controls when opening expense form or changing group
  useEffect(() => {
    if (!activeGroup) return;
    const ids = activeGroup.members.map((m) => m.id);
    setPaidById(activeGroup.members.find((m) => m.is_owner)?.id || ids[0] || 0);
    setEqualParticipantIds(ids);
    const evenPct = ids.length > 0 ? (100 / ids.length).toFixed(1) : "0";
    const pctMap: Record<number, string> = {};
    const custMap: Record<number, string> = {};
    ids.forEach((id) => {
      pctMap[id] = evenPct;
      custMap[id] = "";
    });
    setPercentages(pctMap);
    setCustomAmounts(custMap);
    setItemLines([
      { id: "item-1", name: "Milk & Bread", amount: "", member_ids: ids },
    ]);
  }, [activeGroup, showExpenseForm]);

  const itemizedTotal = useMemo(() => {
    return itemLines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  }, [itemLines]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const memberList = newGroupMembers
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((name) => ({ name }));
      const res = await apiFetch<{ group: Group }>("/api/groups", {
        method: "POST",
        body: JSON.stringify({
          name: newGroupName,
          description: newGroupDesc,
          members: memberList,
        }),
      });
      await onRefresh();
      setSelectedGroupId(res.group.id);
      setShowCreateGroup(false);
      setNewGroupName("");
      setNewGroupDesc("");
      setToast(`Created group "${res.group.name}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group");
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setError("");
    setBusy(true);
    try {
      await apiFetch(`/api/groups/${activeGroup.id}/members`, {
        method: "POST",
        body: JSON.stringify({ name: memberName, upi_id: memberUpi || null }),
      });
      await onRefresh();
      setMemberName("");
      setMemberUpi("");
      setShowAddMember(false);
      setToast("Flatmate added to group.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add member");
    } finally {
      setBusy(false);
    }
  };

  const handleLogSharedExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setError("");
    setBusy(true);

    try {
      const finalAmount =
        splitType === "itemized" && itemizedTotal > 0 ? itemizedTotal : Number(amount);

      let splitDetails: Record<string, unknown> = {};
      if (splitType === "equal") {
        splitDetails = { participant_ids: equalParticipantIds };
      } else if (splitType === "percentage") {
        const pctObj: Record<string, number> = {};
        for (const [k, v] of Object.entries(percentages)) {
          pctObj[k] = Number(v || 0);
        }
        splitDetails = { percentages: pctObj };
      } else if (splitType === "custom") {
        const amtObj: Record<string, number> = {};
        for (const [k, v] of Object.entries(customAmounts)) {
          amtObj[k] = Number(v || 0);
        }
        splitDetails = { amounts: amtObj };
      } else if (splitType === "itemized") {
        splitDetails = {
          items: itemLines.map((l) => ({
            name: l.name.trim() || "Item",
            amount: Number(l.amount),
            member_ids: l.member_ids,
          })),
        };
      }

      await apiFetch("/api/expenses", {
        method: "POST",
        body: JSON.stringify({
          amount: finalAmount,
          category,
          date,
          payment_mode: paymentMode,
          note,
          group_id: activeGroup.id,
          paid_by_member_id: paidById,
          split_type: splitType,
          split_details: splitDetails,
        }),
      });
      await onRefresh();
      setShowExpenseForm(false);
      setAmount("");
      setNote("");
      setToast("Shared expense logged and ledger updated!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log shared expense");
    } finally {
      setBusy(false);
    }
  };

  const handleSettleUp = async () => {
    if (!activeGroup) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/api/groups/${activeGroup.id}/settle`, { method: "POST" });
      await onRefresh();
      setToast(`Settled ${activeGroup.name}! Ledger reset for new cycle.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not settle group");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExpense = async (expenseId: number) => {
    try {
      await apiFetch(`/api/expenses/${expenseId}`, { method: "DELETE" });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete expense");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Group Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGroupId(g.id)}
              className={`px-4 py-2 rounded-2xl text-sm font-semibold border transition flex items-center gap-2 ${
                activeGroup?.id === g.id
                  ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Users className="w-4 h-4" />
              {g.name}
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                  activeGroup?.id === g.id ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {g.members.length}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowCreateGroup(true)}
            className="px-3.5 py-2 rounded-2xl text-xs font-semibold border border-dashed border-emerald-400 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> New Group
          </button>
        </div>

        {activeGroup && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddMember(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" /> Add Flatmate
            </button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setShowExpenseForm(true);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Shared Bill
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium px-4 py-2.5 rounded-2xl">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast("")} className="text-emerald-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium px-4 py-2.5 rounded-2xl">
          {error}
        </div>
      )}

      {!activeGroup ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3">
          <Users className="w-10 h-10 text-emerald-600 mx-auto" />
          <h3 className="text-lg font-bold text-slate-900">No shared groups yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Create a group like &ldquo;Flat 302&rdquo; to track groceries, rent, WiFi, and settle
            at month-end with simplified UPI transfers.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateGroup(true)}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
          >
            Create First Group
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Running Ledger + Simplified Settle Up */}
          <div className="lg:col-span-5 space-y-6">
            {/* Running Per-Person Ledger */}
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {activeGroup.name} Running Ledger
                  </h3>
                  <p className="text-xs text-slate-500">
                    Unsettled total:{" "}
                    <strong className="text-slate-900 tabular-nums">
                      {formatINR(activeGroup.ledger.total_unsettled_spend)}
                    </strong>{" "}
                    ({activeGroup.ledger.unsettled_expense_count} bills)
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {activeGroup.ledger.members.map((m) => {
                  const isPositive = m.net_balance > 0.5;
                  const isNegative = m.net_balance < -0.5;
                  return (
                    <div
                      key={m.member_id}
                      className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {m.name}{" "}
                          {m.is_owner && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 ml-1">
                              You
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Paid {formatINR(m.total_paid)} &middot; Share {formatINR(m.total_share)}
                        </p>
                      </div>
                      <div className="text-right tabular-nums">
                        {isPositive ? (
                          <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full">
                            Gets {formatINR(m.net_balance)}
                          </span>
                        ) : isNegative ? (
                          <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full">
                            Owes {formatINR(Math.abs(m.net_balance))}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-500">Settled</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Month-End Settle Up (Debt Simplification + UPI Deep-Link) */}
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-3xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold">Settle Up (Simplified)</h3>
                  <p className="text-xs text-slate-300">
                    Minimum transfers needed to clear all {activeGroup.members.length} flatmates
                  </p>
                </div>
                {activeGroup.ledger.simplified_transfers.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSettleUp}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1 transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Settled
                  </button>
                )}
              </div>

              {activeGroup.ledger.simplified_transfers.length === 0 ? (
                <div className="rounded-2xl bg-white/10 p-4 text-xs text-slate-200 text-center">
                  All balances in {activeGroup.name} are currently settled!
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeGroup.ledger.simplified_transfers.map((t, idx) => (
                    <div
                      key={`${t.from_member_id}-${t.to_member_id}-${idx}`}
                      className="rounded-2xl bg-white/10 border border-white/10 p-3.5 flex items-center justify-between gap-2"
                    >
                      <div className="text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-white">
                          <span>{t.from_name}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{t.to_name}</span>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          {t.to_upi_id ? `UPI: ${t.to_upi_id}` : "Add flatmate UPI ID for deep-link"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-extrabold text-emerald-300 tabular-nums">
                          {formatINR(t.amount)}
                        </span>
                        {t.upi_link && (
                          <button
                            type="button"
                            onClick={() => setActiveUpiTransfer(t)}
                            className="px-2.5 py-1.5 rounded-xl bg-white text-slate-900 hover:bg-emerald-50 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            Pay via UPI <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Settlement History Log */}
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-bold text-slate-900">Settlement History Log</h3>
              </div>
              {activeGroup.settlement_history.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No past settlements yet. Click &ldquo;Mark Settled&rdquo; at month-end to archive a cycle.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {activeGroup.settlement_history.map((s) => (
                    <div key={s.id} className="p-3 rounded-2xl border border-slate-100 bg-slate-50 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900">Cycle {s.month}</span>
                        <span className="font-semibold text-emerald-700 tabular-nums">
                          {formatINR(s.total_settled)} settled
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 space-y-0.5">
                        {s.transfers.map((tr, i) => (
                          <div key={i}>
                            {tr.from_name} paid {tr.to_name} {formatINR(tr.amount)}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Recent Shared Expenses */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Shared Expense Feed</h3>
                <p className="text-xs text-slate-500">
                  Supports equal, percentage, custom &amp; itemized receipt splits
                </p>
              </div>
            </div>

            {activeGroup.recent_expenses.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No shared expenses logged in {activeGroup.name} yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeGroup.recent_expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className={`p-4 rounded-2xl border transition ${
                      exp.settlement_id
                        ? "border-slate-100 bg-slate-50/70 opacity-75"
                        : "border-slate-200 bg-white hover:border-emerald-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900">{exp.note || exp.category}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {exp.category}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 uppercase">
                            {exp.split_type}
                          </span>
                          {exp.settlement_id && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              Settled
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          Paid by <strong className="text-slate-700">{exp.paid_by_name}</strong> via{" "}
                          {exp.payment_mode} &middot; {exp.date}
                        </p>
                        {exp.split_type === "itemized" && exp.split_details?.items && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {exp.split_details.items.map((it, i) => (
                              <span
                                key={i}
                                className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-lg"
                              >
                                {it.name}: {formatINR(it.amount)} ({it.member_ids.length} ppl)
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-base font-extrabold text-slate-900 tabular-nums">
                          {formatINR(exp.amount)}
                        </span>
                        {!exp.settlement_id && (
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            title="Delete shared expense"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Create Group */}
      {showCreateGroup && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Create Flatmate Group</h3>
              <button type="button" onClick={() => setShowCreateGroup(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateGroup} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Group Name</label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. Flat 302"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Groceries, WiFi, Maid & Rent"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Other Members (comma-separated)
                </label>
                <input
                  type="text"
                  value={newGroupMembers}
                  onChange={(e) => setNewGroupMembers(e.target.value)}
                  placeholder="Aman, Priya, Sahil, Neha"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
              >
                {busy ? "Creating..." : "Create Group"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Flatmate */}
      {showAddMember && activeGroup && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Add Flatmate to {activeGroup.name}</h3>
              <button type="button" onClick={() => setShowAddMember(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleAddMember} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="e.g. Kabir"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  UPI ID (for Settle Up links)
                </label>
                <input
                  type="text"
                  value={memberUpi}
                  onChange={(e) => setMemberUpi(e.target.value)}
                  placeholder="kabir@okicici"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
              >
                {busy ? "Adding..." : "Add Member"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Log Shared Bill with 4 Split Modes */}
      {showExpenseForm && activeGroup && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Add Shared Bill — {activeGroup.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Choose equal, percentage, custom, or itemized receipt split
                </p>
              </div>
              <button type="button" onClick={() => setShowExpenseForm(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleLogSharedExpense} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Total Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required={splitType !== "itemized"}
                    value={splitType === "itemized" ? String(itemizedTotal || amount) : amount}
                    onChange={(e) => setAmount(e.target.value)}
                    disabled={splitType === "itemized"}
                    placeholder="1500"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Paid By</label>
                  <select
                    value={paidById}
                    onChange={(e) => setPaidById(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {activeGroup.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Note</label>
                  <input
                    type="text"
                    required
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Monthly groceries, Blinkit order, WiFi bill"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 mr-1">Paid via:</span>
                {PAYMENT_MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMode(m)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                      paymentMode === m
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {/* Split Type Tabs */}
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3.5 space-y-3">
                <div className="grid grid-cols-4 gap-1.5 bg-slate-200/70 p-1 rounded-xl">
                  {(["equal", "percentage", "custom", "itemized"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSplitType(st)}
                      className={`py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                        splitType === st
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                {splitType === "equal" && (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-600">
                      Select flatmates included in this split ({equalParticipantIds.length} selected):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {activeGroup.members.map((m) => {
                        const checked = equalParticipantIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setEqualParticipantIds((prev) =>
                                checked ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                              );
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                              checked
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-slate-600 border-slate-200"
                            }`}
                          >
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {splitType === "percentage" && (
                  <div className="space-y-2">
                    {activeGroup.members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700">{m.name}</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            value={percentages[m.id] ?? "0"}
                            onChange={(e) =>
                              setPercentages((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-right"
                          />
                          <span className="text-slate-500">%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {splitType === "custom" && (
                  <div className="space-y-2">
                    {activeGroup.members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700">{m.name}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-500">₹</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={customAmounts[m.id] ?? ""}
                            onChange={(e) =>
                              setCustomAmounts((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            placeholder="0"
                            className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-right"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {splitType === "itemized" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
                        <Receipt className="w-3.5 h-3.5 text-emerald-600" /> Receipt Line Items
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setItemLines((prev) => [
                            ...prev,
                            {
                              id: `item-${Date.now()}`,
                              name: "",
                              amount: "",
                              member_ids: activeGroup.members.map((m) => m.id),
                            },
                          ])
                        }
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        + Add Line Item
                      </button>
                    </div>
                    {itemLines.map((line, idx) => (
                      <div key={line.id} className="bg-white rounded-xl border border-slate-200 p-2.5 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            required
                            value={line.name}
                            onChange={(e) =>
                              setItemLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, name: e.target.value } : l))
                              )
                            }
                            placeholder="Item (e.g. Paneer)"
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="1"
                            required
                            value={line.amount}
                            onChange={(e) =>
                              setItemLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, amount: e.target.value } : l))
                              )
                            }
                            placeholder="₹"
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                          />
                          {itemLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setItemLines((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-slate-400 hover:text-red-500 px-1"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {activeGroup.members.map((m) => {
                            const on = line.member_ids.includes(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  setItemLines((prev) =>
                                    prev.map((l, i) =>
                                      i === idx
                                        ? {
                                            ...l,
                                            member_ids: on
                                              ? l.member_ids.filter((id) => id !== m.id)
                                              : [...l.member_ids, m.id],
                                          }
                                        : l
                                    )
                                  )
                                }
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                                  on
                                    ? "bg-emerald-600 text-white border-emerald-600"
                                    : "bg-slate-50 text-slate-500 border-slate-200"
                                }`}
                              >
                                {m.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <p className="text-xs font-semibold text-slate-700 text-right tabular-nums">
                      Items Sum: {formatINR(itemizedTotal)}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowExpenseForm(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  {busy ? "Saving..." : "Save Shared Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: UPI Settlement Link Sheet */}
      {activeUpiTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-sm p-6 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Pay via UPI</h3>
              <button type="button" onClick={() => setActiveUpiTransfer(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1">
              <p className="text-xs text-emerald-800 font-medium">
                {activeUpiTransfer.from_name} paying {activeUpiTransfer.to_name}
              </p>
              <p className="text-2xl font-extrabold text-emerald-900 tabular-nums">
                {formatINR(activeUpiTransfer.amount)}
              </p>
              <p className="text-xs text-emerald-700 font-mono">{activeUpiTransfer.to_upi_id}</p>
            </div>
            {activeUpiTransfer.upi_link && (
              <div className="space-y-2.5">
                <a
                  href={activeUpiTransfer.upi_link}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  Open GPay / PhonePe / Paytm <ExternalLink className="w-4 h-4" />
                </a>
                <p className="text-[11px] text-slate-400 break-all bg-slate-50 p-2 rounded-xl border border-slate-100 font-mono">
                  {activeUpiTransfer.upi_link}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
