"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  IndianRupee,
  Mic,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";

type PreviewTab = "overview" | "flatmates" | "voice";

interface SpendWiseAppPopupProps {
  open: boolean;
  onClose: () => void;
  onReopen: () => void;
  mode: "login" | "register";
  onSwitchMode: (mode: "login" | "register") => void;
}

const LIVE_TOASTS = [
  {
    badge: "Voice Log • 2.4s",
    text: "Logged ₹200 Groceries via UPI",
    tone: "emerald",
  },
  {
    badge: "Flat 302 Split",
    text: "Wi-Fi bill ₹1,200 split 5 ways (₹240 each)",
    tone: "indigo",
  },
  {
    badge: "AI Savings Tip",
    text: "Cut weekend food orders 15% → save ₹2,100/mo",
    tone: "amber",
  },
] as const;

const TABS: { id: PreviewTab; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <Wallet className="w-3.5 h-3.5" /> },
  { id: "flatmates", label: "Flat 302", icon: <Users className="w-3.5 h-3.5" /> },
  { id: "voice", label: "AI & Voice", icon: <Mic className="w-3.5 h-3.5" /> },
];

/**
 * Interactive side popup previewing the SpendWise app experience
 * on the Sign In / Create Account screen.
 */
export default function SpendWiseAppPopup({
  open,
  onClose,
  onReopen,
  mode,
  onSwitchMode,
}: SpendWiseAppPopupProps) {
  const [activeTab, setActiveTab] = useState<PreviewTab>("overview");
  const [paused, setPaused] = useState(false);
  const [toastIndex, setToastIndex] = useState(0);

  useEffect(() => {
    if (!open || paused) return;
    const tabTimer = setInterval(() => {
      setActiveTab((prev) =>
        prev === "overview" ? "flatmates" : prev === "flatmates" ? "voice" : "overview"
      );
    }, 4500);
    return () => clearInterval(tabTimer);
  }, [open, paused]);

  useEffect(() => {
    if (!open) return;
    const toastTimer = setInterval(() => {
      setToastIndex((prev) => (prev + 1) % LIVE_TOASTS.length);
    }, 3200);
    return () => clearInterval(toastTimer);
  }, [open]);

  const currentToast = LIVE_TOASTS[toastIndex];

  if (!open) {
    return (
      <div className="animate-fade-slide-up flex flex-col items-start gap-4">
        <div className="inline-flex items-center gap-2 bg-white/90 backdrop-blur border border-emerald-200 shadow-sm px-3.5 py-1.5 rounded-full">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-semibold text-emerald-800 tracking-wide uppercase">
            Personal + Flatmate Finance Hub
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
          Know where your money goes — and where it{" "}
          <span className="text-emerald-600">should</span> go.
        </h1>

        <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
          Track personal spending, split 5-flatmate bills with 1-tap UPI Settle Up, and log
          expenses in Hinglish in 3 seconds.
        </p>

        <button
          type="button"
          onClick={onReopen}
          className="group inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white border border-emerald-200 shadow-md shadow-emerald-900/5 hover:shadow-lg hover:border-emerald-300 text-sm font-semibold text-slate-800 transition-all duration-200 hover:-translate-y-0.5"
        >
          <span className="w-7 h-7 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shadow-sm">
            SW
          </span>
          <span>Open SpendWise App Popup</span>
          <Sparkles className="w-4 h-4 text-emerald-600 group-hover:rotate-12 transition-transform" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="relative animate-popup-spring"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Floating ambient pill - top right */}
      <div className="hidden sm:flex items-center gap-1.5 absolute -top-3.5 right-6 z-20 bg-white/95 backdrop-blur border border-emerald-200 shadow-lg shadow-emerald-900/10 rounded-full px-3 py-1 animate-float-slow">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
        <span className="text-[11px] font-semibold text-emerald-800">
          UPI &amp; Hinglish Ready
        </span>
      </div>

      {/* Floating ambient pill - bottom left */}
      <div className="hidden sm:flex items-center gap-2 absolute -bottom-3.5 left-6 z-20 bg-slate-900 text-white shadow-xl rounded-2xl px-3.5 py-2 animate-float-reverse">
        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
        <span className="text-[11px] font-medium">
          Avg. user saves <strong className="text-emerald-300">₹4,200/mo</strong>
        </span>
      </div>

      {/* Main SpendWise App Popup Window */}
      <div className="relative bg-white/95 backdrop-blur-xl rounded-3xl border border-slate-200/90 shadow-2xl shadow-emerald-950/10 overflow-hidden">
        {/* Popup Title Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white font-extrabold text-xs flex items-center justify-center shadow-inner">
              SW
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight">SpendWise App</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Preview
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Smart Personal &amp; Flatmate Money Hub
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Minimize SpendWise app popup"
            title="Minimize popup"
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive App Navigation Tabs */}
        <div className="px-4 pt-3 pb-2 bg-slate-50/80 border-b border-slate-100 flex items-center gap-1.5">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setPaused(true);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-semibold transition-all duration-200 ${
                  isActive
                    ? "bg-white text-emerald-700 shadow-sm border border-emerald-200/80"
                    : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* App Popup Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {activeTab === "overview" && (
            <div key="overview" className="animate-form-switch space-y-3.5">
              {/* Balance & AI Health Row */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-700 text-white p-3.5 shadow-md shadow-emerald-600/20">
                  <span className="text-[11px] font-medium text-emerald-100">
                    This Month Spend
                  </span>
                  <div className="text-xl font-extrabold tabular-nums mt-0.5">₹18,450</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold bg-white/15 px-2 py-0.5 rounded-full">
                    <TrendingUp className="w-3 h-3" />
                    34% saved of ₹50k
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-500">
                      AI Health Score
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Grade A
                    </span>
                  </div>
                  <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                    88 <span className="text-xs font-medium text-slate-400">/ 100</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mt-2">
                    <div className="h-full w-[88%] bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-700" />
                  </div>
                </div>
              </div>

              {/* Mini Category Breakdown */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Top Categories</span>
                  <span className="text-[11px] text-slate-400">Auto-tracked</span>
                </div>
                {[
                  { name: "Rent & Flat", amount: "₹9,500", pct: "w-[74%]", color: "bg-emerald-500" },
                  { name: "Groceries", amount: "₹4,150", pct: "w-[46%]", color: "bg-teal-500" },
                  { name: "Food & Chai", amount: "₹2,800", pct: "w-[32%]", color: "bg-amber-500" },
                ].map((cat) => (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-medium text-slate-600">{cat.name}</span>
                      <span className="font-bold text-slate-800 tabular-nums">{cat.amount}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${cat.pct} ${cat.color} rounded-full`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "flatmates" && (
            <div key="flatmates" className="animate-form-switch space-y-3">
              <div className="flex items-center justify-between rounded-2xl bg-indigo-50/80 border border-indigo-100 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-bold text-indigo-950">Flat 302 · 5 Flatmates</div>
                  <div className="text-[11px] text-indigo-600">
                    Debt simplification active (2 transfers)
                  </div>
                </div>
                <span className="text-xs font-extrabold text-indigo-700 bg-white px-2.5 py-1 rounded-xl border border-indigo-100 tabular-nums">
                  ₹6,400 pool
                </span>
              </div>

              <div className="space-y-2">
                {[
                  { from: "Rohan", to: "Aarav", amount: "₹620", tag: "Pay via UPI" },
                  { from: "Meera", to: "You", amount: "₹340", tag: "Receiving" },
                ].map((row) => (
                  <div
                    key={`${row.from}-${row.to}`}
                    className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center">
                        {row.from[0]}
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-800">
                          {row.from} → {row.to}
                        </div>
                        <div className="text-[11px] text-slate-400">Simplified settlement</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-extrabold text-slate-900 tabular-nums">
                        {row.amount}
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                        <IndianRupee className="w-2.5 h-2.5" />
                        {row.tag}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "voice" && (
            <div key="voice" className="animate-form-switch space-y-3">
              <div className="rounded-2xl bg-gradient-to-br from-cyan-50 via-white to-emerald-50 border border-cyan-200/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-900">
                    <span className="w-6 h-6 rounded-full bg-cyan-600 text-white flex items-center justify-center animate-pulse">
                      <Mic className="w-3.5 h-3.5" />
                    </span>
                    Hinglish Voice Logger
                  </span>
                  <span className="text-[10px] font-semibold text-cyan-700 bg-cyan-100 px-2 py-0.5 rounded-full">
                    ~3 sec
                  </span>
                </div>
                <p className="text-xs italic text-slate-700 bg-white rounded-xl border border-slate-200/80 px-3 py-2">
                  &ldquo;Aaj 200 rupaye sabzi ke liye UPI se diye&rdquo;
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="text-[11px] font-semibold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-lg">
                    ₹200
                  </span>
                  <span className="text-[11px] font-semibold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-lg">
                    Groceries
                  </span>
                  <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-lg">
                    UPI
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 ml-auto">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800">What-If AI Simulator</div>
                    <div className="text-[11px] text-slate-500">
                      Save ₹4,200/mo · ₹1.51L in 3 yrs
                    </div>
                  </div>
                </div>
                <Zap className="w-4 h-4 text-amber-500" />
              </div>
            </div>
          )}

          {/* Animated Live Activity Toast inside Popup */}
          <div
            key={toastIndex}
            className="animate-toast-slide flex items-center justify-between gap-2 rounded-2xl bg-slate-900 text-white px-3.5 py-2.5 shadow-md"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                {currentToast.badge}
              </span>
              <span className="text-xs text-slate-100 truncate">{currentToast.text}</span>
            </div>
          </div>

          {/* Popup Footer CTA */}
          <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500">
            <span>Pre-loaded with sample Flat 302 workspace</span>
            <button
              type="button"
              onClick={() => onSwitchMode(mode === "login" ? "register" : "login")}
              className="font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
            >
              {mode === "login" ? "Create free account →" : "Already have an account? →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
