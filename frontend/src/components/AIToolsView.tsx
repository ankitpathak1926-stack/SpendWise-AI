"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  FileWarning,
  LineChart,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  TrendingUp,
  UploadCloud,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { CATEGORY_COLORS, formatINR } from "@/lib/format";
import {
  CATEGORIES,
  PAYMENT_MODES,
  type AIChatMessage,
  type AIChatResponse,
  type Group,
  type MLPredictionsResponse,
  type ReceiptScanResponse,
} from "@/lib/types";

type AIToolTab = "chat" | "predict" | "receipt";

interface AIToolsViewProps {
  groups: Group[];
  onExpenseSaved: () => Promise<void>;
}

const CHAT_SUGGESTIONS = [
  "How much did I spend this month?",
  "Which category has the highest expenses?",
  "How can I save ₹5,000 next month?",
  "Compare my last two months' expenses",
  "Am I exceeding my monthly budget?",
  "Is mahine sabse zyada kharch kis category me hua?",
];

export default function AIToolsView({ groups, onExpenseSaved }: AIToolsViewProps) {
  const [subTab, setSubTab] = useState<AIToolTab>("chat");

  // 1. Chatbot state
  const [messages, setMessages] = useState<AIChatMessage[]>([
    {
      role: "assistant",
      content:
        "Namaste! I am SpendWise AI Assistant. Ask me anything about your monthly spending, budgets, category trends, or how to save more—in English or Hinglish.",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // 2. Prediction state
  const [prediction, setPrediction] = useState<MLPredictionsResponse | null>(null);
  const [predLoading, setPredLoading] = useState(false);
  const [predError, setPredError] = useState("");

  // 3. Receipt Scanner state
  const [dragActive, setDragActive] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ReceiptScanResponse | null>(null);
  const [editMerchant, setEditMerchant] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editCategory, setEditCategory] = useState("Other");
  const [editMode, setEditMode] = useState("UPI");
  const [editNote, setEditNote] = useState("");
  const [editGroupId, setEditGroupId] = useState<string>("");
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmSuccess, setConfirmSuccess] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chatLoading]);

  const loadPredictions = useCallback(async () => {
    setPredLoading(true);
    setPredError("");
    try {
      const data = await apiFetch<MLPredictionsResponse>("/api/ai/predictions");
      setPrediction(data);
    } catch (err) {
      setPredError(err instanceof Error ? err.message : "Failed to load ML predictions.");
    } finally {
      setPredLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === "predict" && !prediction && !predLoading) {
      loadPredictions();
    }
  }, [subTab, prediction, predLoading, loadPredictions]);

  const sendChatMessage = async (textOverride?: string) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || chatLoading) return;

    const historyPayload = messages
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, { role: "user", content: text }]);
    if (!textOverride) setChatInput("");
    setChatError("");
    setChatLoading(true);

    try {
      const res = await apiFetch<AIChatResponse>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: text, history: historyPayload }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.reply,
          highlights: res.highlights,
          mode: res.mode,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Failed to get AI response.");
    } finally {
      setChatLoading(false);
    }
  };

  const handleReceiptFile = async (file: File) => {
    setScanError("");
    setConfirmSuccess("");
    setAllowDuplicate(false);

    const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    const lowerName = file.name.toLowerCase();
    const validExt = [".jpg", ".jpeg", ".png", ".webp"].some((ext) => lowerName.endsWith(ext));
    if (!allowedTypes.includes(file.type) && !validExt) {
      setScanError("Unsupported file format. Please upload JPG, JPEG, PNG, or WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setScanError("Receipt image exceeds maximum size of 5 MB.");
      return;
    }

    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setScanning(true);
    setScanResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiFetch<ReceiptScanResponse>("/api/ai/receipt/scan", {
        method: "POST",
        body: formData,
      });
      setScanResult(res);
      setEditMerchant(res.merchant || "");
      setEditAmount(res.total_amount !== null ? String(res.total_amount) : "");
      setEditDate(res.date || new Date().toISOString().slice(0, 10));
      setEditCategory(res.suggested_category || "Other");
      setEditNote(res.merchant ? `${res.merchant} (Receipt)` : "Receipt Expense");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to scan receipt.");
    } finally {
      setScanning(false);
    }
  };

  const handleConfirmReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanResult || confirming) return;
    const amt = Number(editAmount);
    if (!editMerchant.trim() || Number.isNaN(amt) || amt <= 0) {
      setScanError("Please enter a valid merchant name and positive total amount before saving.");
      return;
    }

    setScanError("");
    setConfirming(true);
    try {
      await apiFetch("/api/ai/receipt/confirm", {
        method: "POST",
        body: JSON.stringify({
          scan_id: scanResult.scan_id,
          merchant: editMerchant.trim(),
          amount: amt,
          category: editCategory,
          date: editDate,
          payment_mode: editMode,
          note: editNote.trim(),
          group_id: editGroupId ? Number(editGroupId) : null,
          allow_duplicate: allowDuplicate,
        }),
      });
      setConfirmSuccess(`Saved ₹${amt.toLocaleString("en-IN")} expense for "${editMerchant.trim()}"!`);
      setScanResult(null);
      setPreviewUrl(null);
      setPrediction(null); // invalidate prediction cache
      await onExpenseSaved();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Could not save receipt expense.");
    } finally {
      setConfirming(false);
    }
  };

  const toolTabs: { id: AIToolTab; label: string; icon: React.ReactNode; desc: string }[] = [
    {
      id: "chat",
      label: "AI Financial Assistant",
      icon: <MessageSquare className="w-4 h-4" />,
      desc: "English & Hinglish Q&A",
    },
    {
      id: "predict",
      label: "Expense Prediction",
      icon: <LineChart className="w-4 h-4" />,
      desc: "Scikit-learn ML Forecast",
    },
    {
      id: "receipt",
      label: "Receipt Scanner",
      icon: <Camera className="w-4 h-4" />,
      desc: "Scan & Confirm Bills",
    },
  ];

  return (
    <div className="space-y-6">
      {/* AI Tools Sub-navigation */}
      <div className="bg-white rounded-3xl border border-slate-200 p-3 shadow-sm flex flex-wrap gap-2">
        {toolTabs.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`flex-1 min-w-[180px] flex items-center gap-3 px-4 py-3 rounded-2xl text-left transition ${
                active
                  ? "bg-emerald-700 text-white shadow-sm"
                  : "bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  active ? "bg-white/15 text-emerald-100" : "bg-white text-emerald-700 border border-slate-200"
                }`}
              >
                {t.icon}
              </div>
              <div>
                <div className="text-xs font-bold">{t.label}</div>
                <div className={`text-[11px] ${active ? "text-emerald-100" : "text-slate-500"}`}>
                  {t.desc}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 1. AI FINANCIAL CHATBOT */}
      {subTab === "chat" && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[620px]">
          <div className="px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-emerald-900 to-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
                <Bot className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  SpendWise AI Assistant
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 font-semibold">
                    Live Data
                  </span>
                </h2>
                <p className="text-xs text-emerald-100/80">
                  Personalized insights from your transactions &amp; budgets (English + Hinglish)
                </p>
              </div>
            </div>
          </div>

          {/* Quick prompts */}
          <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50 flex items-center gap-2 overflow-x-auto">
            {CHAT_SUGGESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendChatMessage(q)}
                disabled={chatLoading}
                className="shrink-0 text-[11px] font-medium px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-emerald-400 hover:text-emerald-800 transition"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Message thread */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#f9fbfa]">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-line ${
                    m.role === "user"
                      ? "bg-emerald-700 text-white rounded-br-sm"
                      : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-sm"
                  }`}
                >
                  {m.content}
                  {m.highlights && m.highlights.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-slate-100">
                      {m.highlights.map((h, i) => (
                        <span
                          key={i}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700"
                        >
                          {h}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs text-slate-500 flex items-center gap-2 shadow-sm">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  Analyzing your transactions...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {chatError && (
            <div className="px-5 py-2 bg-red-50 border-t border-red-100 text-xs text-red-700">
              {chatError}
            </div>
          )}

          {/* Input bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChatMessage();
            }}
            className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask e.g. 'How can I save ₹5,000 next month?' or 'Is mahine kitna kharch hua?'"
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Send className="w-4 h-4" /> Send
            </button>
          </form>
        </div>
      )}

      {/* 2. ML-BASED EXPENSE PREDICTION */}
      {subTab === "predict" && (
        <div className="space-y-6">
          {predLoading && !prediction ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              Running Scikit-learn expense forecast...
            </div>
          ) : predError ? (
            <div className="bg-red-50 border border-red-200 rounded-3xl p-6 text-sm text-red-700 flex items-center justify-between">
              <span>{predError}</span>
              <button
                type="button"
                onClick={loadPredictions}
                className="px-3 py-1.5 rounded-xl bg-white border border-red-200 text-xs font-semibold"
              >
                Retry
              </button>
            </div>
          ) : prediction ? (
            <>
              {/* Top Forecast Banner */}
              <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white rounded-3xl p-6 sm:p-7 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-8 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-white/15 text-emerald-200">
                      <TrendingUp className="w-3.5 h-3.5" /> Next Month ML Forecast ({prediction.next_month.label})
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                        prediction.reliability.level === "high"
                          ? "bg-emerald-500/25 text-emerald-200"
                          : prediction.reliability.level === "medium"
                          ? "bg-amber-500/25 text-amber-200"
                          : "bg-rose-500/25 text-rose-200"
                      }`}
                    >
                      Reliability: {prediction.reliability.level.toUpperCase()} ({prediction.reliability.score}%)
                    </span>
                  </div>
                  <div className="text-3xl sm:text-4xl font-extrabold tabular-nums">
                    {formatINR(prediction.next_month.predicted_total)}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300">
                    Expected range: {formatINR(prediction.next_month.confidence_low)} –{" "}
                    {formatINR(prediction.next_month.confidence_high)} ·{" "}
                    {prediction.reliability.months_analyzed} month(s) &amp;{" "}
                    {prediction.reliability.transactions_analyzed} transactions analyzed
                  </p>
                </div>

                <div className="lg:col-span-4 bg-white/10 rounded-2xl p-4 border border-white/15 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Total Monthly Budget</span>
                    <strong className="tabular-nums">{formatINR(prediction.total_budget)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Over-Budget Risk Categories</span>
                    <strong className={prediction.over_budget_categories.length ? "text-amber-300" : "text-emerald-300"}>
                      {prediction.over_budget_categories.length}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={loadPredictions}
                    className="w-full mt-2 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Recompute Forecast
                  </button>
                </div>
              </div>

              {/* Charts Row: Historical vs Predicted + Category Forecast vs Budget */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Historical vs Predicted Monthly Bar Chart */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Historical vs. Predicted Monthly Spend
                    </h3>
                    <p className="text-xs text-slate-500">
                      Past monthly totals alongside {prediction.next_month.label} ML projection
                    </p>
                  </div>
                  {prediction.historical_months.length === 0 ? (
                    <div className="h-48 flex items-center justify-center text-xs text-slate-400">
                      No historical expenses available yet.
                    </div>
                  ) : (
                    (() => {
                      const points = [
                        ...prediction.historical_months.map((m) => ({
                          label: m.label,
                          total: m.total,
                          isForecast: false,
                        })),
                        {
                          label: `${prediction.next_month.label} (Pred)`,
                          total: prediction.next_month.predicted_total,
                          isForecast: true,
                        },
                      ];
                      const maxVal = Math.max(...points.map((p) => p.total), 100);
                      return (
                        <div className="h-52 flex items-end gap-3 pt-6">
                          {points.map((pt, i) => {
                            const pct = Math.round((pt.total / maxVal) * 100);
                            return (
                              <div
                                key={i}
                                className="flex-1 flex flex-col items-center justify-end h-full gap-1.5"
                              >
                                <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
                                  {formatINR(pt.total)}
                                </span>
                                <div className="w-full max-w-[48px] h-32 bg-slate-100 rounded-xl flex items-end p-0.5">
                                  <div
                                    className={`w-full rounded-lg transition-all duration-300 ${
                                      pt.isForecast
                                        ? "bg-indigo-600 border-2 border-indigo-300"
                                        : "bg-emerald-500"
                                    }`}
                                    style={{ height: `${Math.max(pct, 6)}%` }}
                                  />
                                </div>
                                <span
                                  className={`text-[10px] font-semibold text-center ${
                                    pt.isForecast ? "text-indigo-700" : "text-slate-500"
                                  }`}
                                >
                                  {pt.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()
                  )}
                </div>

                {/* Budget vs Predicted Category Bars */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Category-wise Forecast vs. Budget
                    </h3>
                    <p className="text-xs text-slate-500">
                      Highlights categories likely to exceed monthly limits
                    </p>
                  </div>
                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {prediction.category_forecasts.length === 0 ? (
                      <p className="text-xs text-slate-400 py-8 text-center">
                        Add expenses to generate category-level forecasts.
                      </p>
                    ) : (
                      prediction.category_forecasts.map((cf) => {
                        const barPct =
                          cf.budget_limit > 0
                            ? Math.min(100, Math.round((cf.predicted_amount / cf.budget_limit) * 100))
                            : 100;
                        return (
                          <div key={cf.category} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: CATEGORY_COLORS[cf.category] || "#64748b" }}
                                />
                                {cf.category}
                                {cf.will_exceed_budget && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">
                                    Over Budget
                                  </span>
                                )}
                              </span>
                              <span className="tabular-nums text-slate-600">
                                <strong>{formatINR(cf.predicted_amount)}</strong>
                                {cf.budget_limit > 0 ? ` / ${formatINR(cf.budget_limit)}` : " (No cap)"}
                              </span>
                            </div>
                            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  cf.will_exceed_budget ? "bg-rose-500" : "bg-emerald-500"
                                }`}
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Prediction Explanations */}
              <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-600" /> Forecast Explanations &amp; Reliability
                </h3>
                <ul className="space-y-2">
                  {prediction.explanations.map((exp, idx) => (
                    <li
                      key={idx}
                      className="text-xs sm:text-sm text-slate-700 bg-slate-50 border border-slate-100 rounded-2xl px-4 py-2.5"
                    >
                      {exp}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* 3. AI RECEIPT SCANNER */}
      {subTab === "receipt" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Upload Zone */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Upload Receipt Image</h2>
              <p className="text-xs text-slate-500">
                Supports JPG, JPEG, PNG, and WEBP up to 5 MB. Nothing is saved until you confirm.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleReceiptFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition ${
                dragActive
                  ? "border-emerald-500 bg-emerald-50/70"
                  : "border-slate-300 hover:border-emerald-400 bg-slate-50/50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleReceiptFile(f);
                }}
              />
              <UploadCloud className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-800">
                Drag &amp; drop receipt here, or click to browse
              </p>
              <p className="text-xs text-slate-400 mt-1">JPG, JPEG, PNG, WEBP · Max 5 MB</p>
            </div>

            {previewUrl && (
              <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 p-2">
                <img
                  src={previewUrl}
                  alt="Uploaded receipt preview"
                  className="max-h-64 w-full object-contain rounded-xl"
                />
              </div>
            )}

            {scanning && (
              <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Scanning receipt and extracting merchant, date, amount &amp; items...
              </div>
            )}

            {scanError && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <FileWarning className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scanError}</span>
              </div>
            )}

            {confirmSuccess && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{confirmSuccess}</span>
              </div>
            )}
          </div>

          {/* Editable Preview */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
            {!scanResult ? (
              <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
                <Camera className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-semibold text-slate-600">No Receipt Scanned Yet</p>
                <p className="text-xs max-w-sm">
                  Upload a receipt image on the left to preview extracted merchant, date, items, and category before saving.
                </p>
              </div>
            ) : (
              <form onSubmit={handleConfirmReceipt} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900">Editable Receipt Preview</h3>
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                    Confidence: {scanResult.confidence.toUpperCase()} · {scanResult.extraction_mode}
                  </span>
                </div>

                {scanResult.is_duplicate && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Duplicate receipt detected: this exact image was already confirmed earlier.
                      </span>
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowDuplicate}
                        onChange={(e) => setAllowDuplicate(e.target.checked)}
                        className="rounded border-amber-400"
                      />
                      <span>Save anyway (override duplicate check)</span>
                    </label>
                  </div>
                )}

                {scanResult.warning && (
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    {scanResult.warning}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Merchant Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editMerchant}
                      onChange={(e) => setEditMerchant(e.target.value)}
                      placeholder="e.g. Blinkit / Apollo Pharmacy"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Total Amount (₹)
                    </label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Transaction Date
                    </label>
                    <input
                      type="date"
                      required
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Category
                    </label>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Payment Mode
                    </label>
                    <select
                      value={editMode}
                      onChange={(e) => setEditMode(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white"
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Scope
                    </label>
                    <select
                      value={editGroupId}
                      onChange={(e) => setEditGroupId(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white"
                    >
                      <option value="">Personal Expense</option>
                      {groups.map((g) => (
                        <option key={g.id} value={String(g.id)}>
                          Group: {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Note</label>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm"
                  />
                </div>

                {scanResult.items.length > 0 && (
                  <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3.5 space-y-2">
                    <div className="text-xs font-bold text-slate-700">Extracted Line Items</div>
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {scanResult.items.map((item, idx) => (
                        <div key={idx} className="flex justify-between text-xs text-slate-600">
                          <span>{item.name}</span>
                          <span className="font-semibold tabular-nums">{formatINR(item.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setScanResult(null);
                      setPreviewUrl(null);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    disabled={confirming || (scanResult.is_duplicate && !allowDuplicate)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {confirming ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Saving...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" /> Confirm &amp; Save Expense
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
