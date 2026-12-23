"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BellRing,
  CalendarRange,
  Download,
  Edit3,
  LayoutDashboard,
  LogOut,
  Mic,
  Plus,
  ReceiptText,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import AuthGate from "@/components/AuthGate";
import AISavingsView from "@/components/AISavingsView";
import AIToolsView from "@/components/AIToolsView";
import BudgetsRecurringView from "@/components/BudgetsRecurringView";
import { CategoryDonutChart, MonthlyTrendChart } from "@/components/Charts";
import ExpenseModal from "@/components/ExpenseModal";
import FlatmateView from "@/components/FlatmateView";
import ProfileModal from "@/components/ProfileModal";
import UpiDetectModal from "@/components/UpiDetectModal";
import VoiceAssistantModal from "@/components/VoiceAssistantModal";
import { apiFetch, getStoredToken, setStoredToken } from "@/lib/api";
import {
  formatINR,
  getLast30Range,
  getMonthRange,
  getWeekRange,
} from "@/lib/format";
import {
  CATEGORIES,
  PAYMENT_MODES,
  type Expense,
  type Group,
  type RecurringRule,
  type User,
} from "@/lib/types";

type NavTab = "overview" | "personal" | "flatmates" | "ai" | "aitools" | "budgets";
type DatePreset = "month" | "week" | "30d" | "custom";

export default function SpendWiseApp() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [llmConfigured, setLlmConfigured] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [budgets, setBudgets] = useState<Record<string, number>>({});
  const [recurring, setRecurring] = useState<RecurringRule[]>([]);

  // Date range filters
  const defaultMonth = getMonthRange();
  const [datePreset, setDatePreset] = useState<DatePreset>("month");
  const [startDate, setStartDate] = useState(defaultMonth.start);
  const [endDate, setEndDate] = useState(defaultMonth.end);

  // Personal expense filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterMode, setFilterMode] = useState("All");

  // Modals
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    const [expRes, grpRes, bdgRes, recRes, metaRes] = await Promise.all([
      apiFetch<{ expenses: Expense[] }>("/api/expenses"),
      apiFetch<{ groups: Group[] }>("/api/groups"),
      apiFetch<{ budgets: Record<string, number> }>("/api/budgets"),
      apiFetch<{ recurring: RecurringRule[] }>("/api/recurring"),
      apiFetch<{ llm_configured: boolean }>("/api/meta"),
    ]);
    setExpenses(expRes.expenses);
    setGroups(grpRes.groups);
    setBudgets(bdgRes.budgets);
    setRecurring(recRes.recurring);
    setLlmConfigured(metaRes.llm_configured);
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setBooting(false);
      return;
    }
    apiFetch<User>("/api/auth/me")
      .then(async (u) => {
        setUser(u);
        await loadWorkspaceData();
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, [loadWorkspaceData]);

  const handleAuthenticated = async (loggedUser: User) => {
    setUser(loggedUser);
    await loadWorkspaceData();
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setExpenses([]);
    setGroups([]);
  };

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === "month") {
      const r = getMonthRange();
      setStartDate(r.start);
      setEndDate(r.end);
    } else if (preset === "week") {
      const r = getWeekRange();
      setStartDate(r.start);
      setEndDate(r.end);
    } else if (preset === "30d") {
      const r = getLast30Range();
      setStartDate(r.start);
      setEndDate(r.end);
    }
  };

  const rangeExpenses = useMemo(() => {
    return expenses.filter((e) => e.date >= startDate && e.date <= endDate);
  }, [expenses, startDate, endDate]);

  const personalFilteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rangeExpenses.filter((e) => {
      if (e.group_id !== null) return false;
      if (filterCategory !== "All" && e.category !== filterCategory) return false;
      if (filterMode !== "All" && e.payment_mode !== filterMode) return false;
      if (q && !e.note.toLowerCase().includes(q) && !e.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rangeExpenses, filterCategory, filterMode, searchQuery]);

  const kpis = useMemo(() => {
    const totalSpend = rangeExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
    const personalSpend = rangeExpenses
      .filter((e) => e.group_id === null)
      .reduce((sum, e) => sum + Number(e.amount), 0);
    const groupSpend = totalSpend - personalSpend;

    const income = Number(user?.monthly_income || 0);
    const savingsRate = income > 0 ? Math.round(((income - totalSpend) / income) * 100) : 0;

    let myGroupNet = 0;
    for (const g of groups) {
      const me = g.ledger.members.find((m) => m.is_owner);
      if (me) myGroupNet += me.net_balance;
    }

    const dueCount = recurring.filter((r) => r.is_due).length;

    return {
      totalSpend,
      personalSpend,
      groupSpend,
      income,
      savingsRate,
      myGroupNet: Math.round(myGroupNet * 100) / 100,
      dueCount,
    };
  }, [rangeExpenses, user, groups, recurring]);

  const handleDeleteExpense = async (id: number) => {
    await apiFetch(`/api/expenses/${id}`, { method: "DELETE" });
    await loadWorkspaceData();
  };

  const handleExportCSV = () => {
    const header = ["Date", "Scope", "Category", "Payment Mode", "Amount (INR)", "Note", "Source"];
    const rows = rangeExpenses.map((e) => [
      e.date,
      e.group_id ? "Group" : "Personal",
      e.category,
      e.payment_mode,
      String(e.amount),
      `"${(e.note || "").replace(/"/g, '""')}"`,
      e.source,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `spendwise-${startDate}-to-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f8f7]">
        <div className="flex items-center gap-3 text-slate-600 text-sm font-semibold">
          <span className="w-3 h-3 rounded-full bg-emerald-600 animate-ping" />
          Loading SpendWise...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "overview", label: "Dashboard", icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: "personal", label: "Personal", icon: <Wallet className="w-4 h-4" /> },
    {
      id: "flatmates",
      label: "Flatmates",
      icon: <Users className="w-4 h-4" />,
      badge: groups.length || undefined,
    },
    { id: "ai", label: "AI Savings", icon: <Sparkles className="w-4 h-4" /> },
    { id: "aitools", label: "AI Tools", icon: <Sparkles className="w-4 h-4" /> },
    {
      id: "budgets",
      label: "Budgets & Bills",
      icon: <ReceiptText className="w-4 h-4" />,
      badge: kpis.dueCount || undefined,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f6f8f7] pb-24">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center shadow-sm">
              SW
            </div>
            <div>
              <span className="font-bold text-slate-900 text-base block leading-none">
                SpendWise
              </span>
              <span className="text-[11px] text-slate-500">
                Hi, {user.name.split(" ")[0]}
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-2xl">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                  activeTab === item.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.icon}
                {item.label}
                {item.badge ? (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUpiModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
              UPI Scan
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingExpense(null);
                setExpenseModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add Expense</span>
            </button>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              title="Profile & UPI Settings"
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 text-slate-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="md:hidden flex overflow-x-auto gap-1 px-4 pb-2.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === item.id
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Global Date Range Filter Bar on Overview & Personal */}
        {(activeTab === "overview" || activeTab === "personal") && (
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <CalendarRange className="w-4 h-4 text-slate-400 mr-1" />
              {(
                [
                  ["month", "This Month"],
                  ["week", "Last 7 Days"],
                  ["30d", "Last 30 Days"],
                  ["custom", "Custom Range"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyDatePreset(key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    datePreset === key
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setDatePreset("custom");
                  setStartDate(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setDatePreset("custom");
                  setEndDate(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>
          </div>
        )}

        {/* TAB 1: OVERVIEW DASHBOARD */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* Due Recurring Banner */}
            {kpis.dueCount > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900 font-medium">
                  <BellRing className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    You have <strong>{kpis.dueCount}</strong> recurring bill(s) due right now.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("budgets")}
                  className="px-3 py-1.5 rounded-xl bg-amber-200 hover:bg-amber-300 text-amber-950 text-xs font-bold shrink-0"
                >
                  Review Bills
                </button>
              </div>
            )}

            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
                <span className="text-xs font-semibold text-slate-500">Total Spend (Range)</span>
                <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                  {formatINR(kpis.totalSpend)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  Personal {formatINR(kpis.personalSpend)} &middot; Group {formatINR(kpis.groupSpend)}
                </p>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
                <span className="text-xs font-semibold text-slate-500">Monthly Income &amp; Savings</span>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                  {kpis.income > 0 ? `${kpis.savingsRate}%` : "Set Income"}
                </p>
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  {kpis.income > 0
                    ? `Income ${formatINR(kpis.income)}/mo`
                    : "Click Settings icon to add income"}
                </p>
              </div>

              <div
                onClick={() => setActiveTab("flatmates")}
                className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm cursor-pointer hover:border-emerald-300 transition"
              >
                <span className="text-xs font-semibold text-slate-500">Flatmate Net Balance</span>
                <p
                  className={`text-2xl font-extrabold mt-1 tabular-nums ${
                    kpis.myGroupNet >= 0 ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {kpis.myGroupNet >= 0
                    ? `+${formatINR(kpis.myGroupNet)}`
                    : `-${formatINR(Math.abs(kpis.myGroupNet))}`}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {kpis.myGroupNet >= 0 ? "Owed to you across groups" : "You owe across groups"}
                </p>
              </div>

              <div
                onClick={() => setActiveTab("ai")}
                className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-3xl p-5 shadow-md cursor-pointer hover:opacity-95 transition"
              >
                <span className="text-xs font-semibold text-emerald-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> AI Savings Assistant
                </span>
                <p className="text-lg font-bold mt-1">Simulate &amp; Save More</p>
                <p className="text-[11px] text-emerald-100 mt-1">
                  View weekend spikes &amp; &ldquo;what-if&rdquo; ₹ projections &rarr;
                </p>
              </div>
            </div>

            {/* Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                <h3 className="text-base font-bold text-slate-900">Category Breakdown</h3>
                <CategoryDonutChart expenses={rangeExpenses} />
              </div>

              <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                <h3 className="text-base font-bold text-slate-900">Monthly Spending Trend</h3>
                <MonthlyTrendChart expenses={expenses} />
              </div>
            </div>

            {/* Recent Activity + Quick Flatmate Ledger */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900">Recent Transactions</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("personal")}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="space-y-2.5">
                  {rangeExpenses.slice(0, 6).map((exp) => (
                    <div
                      key={exp.id}
                      className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {exp.note || exp.category}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {exp.date} &middot; {exp.category} &middot; {exp.payment_mode}
                          {exp.group_id ? " · Shared Group" : ""}
                          {exp.source !== "manual" ? ` · ${exp.source}` : ""}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-slate-900 tabular-nums ml-3">
                        {formatINR(exp.amount)}
                      </span>
                    </div>
                  ))}
                  {rangeExpenses.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-6">
                      No transactions recorded for this period.
                    </p>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900">Active Flatmate Groups</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("flatmates")}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Settle Up
                  </button>
                </div>
                <div className="space-y-3">
                  {groups.map((g) => (
                    <div
                      key={g.id}
                      onClick={() => setActiveTab("flatmates")}
                      className="p-4 rounded-2xl border border-slate-200 hover:border-emerald-300 cursor-pointer transition space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-slate-900">{g.name}</span>
                        <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                          {formatINR(g.ledger.total_unsettled_spend)} unsettled
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {g.members.length} members &middot;{" "}
                        {g.ledger.simplified_transfers.length} simplified transfer(s) pending
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PERSONAL EXPENSES */}
        {activeTab === "personal" && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Personal Expense Ledger</h2>
                <p className="text-xs text-slate-500">
                  Track Cash, UPI, and Card transactions with auto-categorization
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUpiModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <Smartphone className="w-3.5 h-3.5 text-emerald-600" /> Auto-Detect UPI
                </button>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingExpense(null);
                    setExpenseModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Log Expense
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search merchant, note, or category..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="All">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                <option value="All">All Payment Modes</option>
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-3 px-2 font-semibold">Date</th>
                    <th className="py-3 px-2 font-semibold">Note</th>
                    <th className="py-3 px-2 font-semibold">Category</th>
                    <th className="py-3 px-2 font-semibold">Mode</th>
                    <th className="py-3 px-2 font-semibold">Source</th>
                    <th className="py-3 px-2 font-semibold text-right">Amount</th>
                    <th className="py-3 px-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {personalFilteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-2 text-slate-600 whitespace-nowrap">{exp.date}</td>
                      <td className="py-3 px-2 font-semibold text-slate-900">{exp.note || "—"}</td>
                      <td className="py-3 px-2">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {exp.category}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-slate-600">{exp.payment_mode}</td>
                      <td className="py-3 px-2">
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                          {exp.source}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-bold text-slate-900 tabular-nums">
                        {formatINR(exp.amount)}
                      </td>
                      <td className="py-3 px-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExpense(exp);
                            setExpenseModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {personalFilteredExpenses.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-400">
                  No personal expenses match the current filter.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: FLATMATE MODE */}
        {activeTab === "flatmates" && (
          <FlatmateView groups={groups} onRefresh={loadWorkspaceData} />
        )}

        {/* TAB 4: AI SAVINGS ASSISTANT */}
        {activeTab === "ai" && <AISavingsView />}

        {/* TAB 4B: AI TOOLS (CHATBOT, ML PREDICTION, RECEIPT SCANNER) */}
        {activeTab === "aitools" && (
          <AIToolsView groups={groups} onExpenseSaved={loadWorkspaceData} />
        )}

        {/* TAB 5: BUDGETS & RECURRING */}
        {activeTab === "budgets" && (
          <BudgetsRecurringView
            budgets={budgets}
            expenses={expenses}
            recurring={recurring}
            groups={groups}
            onRefresh={loadWorkspaceData}
          />
        )}
      </main>

      {/* Floating 3-Second Voice Assistant Trigger */}
      <button
        type="button"
        onClick={() => setVoiceOpen(true)}
        className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 px-4 py-3.5 rounded-full bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold shadow-xl shadow-slate-900/25 transition"
      >
        <Mic className="w-4 h-4 text-emerald-400" />
        Voice Log (3s)
      </button>

      {/* Modals */}
      <ExpenseModal
        open={expenseModalOpen}
        editingExpense={editingExpense}
        onClose={() => setExpenseModalOpen(false)}
        onSaved={loadWorkspaceData}
      />

      <UpiDetectModal
        open={upiModalOpen}
        groups={groups}
        onClose={() => setUpiModalOpen(false)}
        onImported={loadWorkspaceData}
      />

      <VoiceAssistantModal
        open={voiceOpen}
        groups={groups}
        onClose={() => setVoiceOpen(false)}
        onExpenseSaved={loadWorkspaceData}
      />

      <ProfileModal
        open={profileOpen}
        user={user}
        llmConfigured={llmConfigured}
        onClose={() => setProfileOpen(false)}
        onUpdated={(updated) => setUser(updated)}
      />
    </div>
  );
}
