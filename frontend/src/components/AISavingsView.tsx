"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, Calculator, Lightbulb, RefreshCw, ShieldAlert, Sparkles, TrendingUp } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { AIInsightsResponse, WhatIfResponse } from "@/lib/types";

export default function AISavingsView() {
  const [insights, setInsights] = useState<AIInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [cuts, setCuts] = useState<Record<string, number>>({
    Food: 2000,
    Entertainment: 500,
    Shopping: 1000,
  });
  const [simResult, setSimResult] = useState<WhatIfResponse | null>(null);

  const loadInsights = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<AIInsightsResponse>("/api/ai/insights");
      setInsights(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInsights();
  }, []);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<WhatIfResponse>("/api/ai/simulate", {
          method: "POST",
          body: JSON.stringify({ cuts }),
        });
        setSimResult(res);
      } catch {
        // Ignore transient simulation errors
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [cuts]);

  if (loading && !insights) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-sm text-slate-500">
        Analyzing your personal &amp; flatmate spending patterns...
      </div>
    );
  }

  if (!insights) return null;

  const simCategories = ["Food", "Groceries", "Entertainment", "Shopping", "Travel"];

  return (
    <div className="space-y-6">
      {/* Top Financial Health Card */}
      <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-white/15 text-emerald-200">
              <Sparkles className="w-3.5 h-3.5" /> Monthly AI Financial Health Card
            </span>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/10 text-slate-200">
              {insights.llm_mode === "external_llm"
                ? "Powered by External LLM (.env)"
                : "Smart Statistical Engine (Local)"}
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {insights.health_grade} Financial Health
          </h2>
          <p className="text-sm text-emerald-100 leading-relaxed max-w-2xl">
            {insights.ai_summary}
          </p>
          <div className="flex flex-wrap gap-4 pt-2 text-xs">
            <div className="bg-white/10 rounded-2xl px-4 py-2.5">
              <span className="text-emerald-200 block">This Month Spend</span>
              <strong className="text-base tabular-nums">{formatINR(insights.this_month_total)}</strong>
            </div>
            <div className="bg-white/10 rounded-2xl px-4 py-2.5">
              <span className="text-emerald-200 block">Savings Rate</span>
              <strong className="text-base tabular-nums">{insights.savings_rate}%</strong>
            </div>
            <div className="bg-white/10 rounded-2xl px-4 py-2.5">
              <span className="text-emerald-200 block">Weekend Daily Avg</span>
              <strong className="text-base tabular-nums">{formatINR(insights.weekend_avg_daily)}</strong>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col items-center justify-center bg-white/10 rounded-3xl p-5 border border-white/15">
          <span className="text-xs uppercase tracking-wider text-emerald-200 font-semibold">
            Health Score
          </span>
          <div className="text-5xl font-extrabold tabular-nums my-2">
            {insights.health_score}
            <span className="text-lg font-medium text-emerald-200">/100</span>
          </div>
          <button
            type="button"
            onClick={loadInsights}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Analysis
          </button>
        </div>
      </div>

      {/* Patterns + Actionable Suggestions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900">Detected Spending Patterns</h3>
          </div>
          <div className="space-y-2.5">
            {insights.patterns.map((p, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-100 text-xs sm:text-sm text-slate-800 leading-relaxed flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>{p}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold text-slate-900">Actionable Saving Suggestions</h3>
          </div>
          <div className="space-y-2.5">
            {insights.suggestions.map((s, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-100 text-xs sm:text-sm text-slate-800 leading-relaxed"
              >
                {s}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive What-If Savings Simulator */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                &ldquo;What-If&rdquo; Savings Simulator
              </h3>
              <p className="text-xs text-slate-500">
                Slide monthly cut-backs per category to project annual &amp; 3-year savings
              </p>
            </div>
          </div>
          {simResult && (
            <div className="bg-emerald-50 border border-emerald-200 px-4 py-2 rounded-2xl text-right">
              <span className="text-[11px] font-semibold text-emerald-700 block">
                1-Year Projected Savings
              </span>
              <span className="text-xl font-extrabold text-emerald-900 tabular-nums">
                {formatINR(simResult.yearly_savings)}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-4">
            {simCategories.map((cat) => {
              const val = cuts[cat] ?? 0;
              return (
                <div key={cat} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700">Cut {cat} by</span>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      {formatINR(val)} / month
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={6000}
                    step={250}
                    value={val}
                    onChange={(e) =>
                      setCuts((prev) => ({ ...prev, [cat]: Number(e.target.value) }))
                    }
                    className="w-full accent-emerald-600"
                  />
                </div>
              );
            })}
          </div>

          {simResult && (
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white p-3.5 rounded-2xl border border-slate-100">
                  <span className="text-[11px] text-slate-500 block">Monthly Saved</span>
                  <strong className="text-lg font-extrabold text-slate-900 tabular-nums">
                    {formatINR(simResult.monthly_savings)}
                  </strong>
                </div>
                <div className="bg-white p-3.5 rounded-2xl border border-slate-100">
                  <span className="text-[11px] text-slate-500 block">3-Year Corpus</span>
                  <strong className="text-lg font-extrabold text-emerald-700 tabular-nums">
                    {formatINR(simResult.three_year_savings)}
                  </strong>
                </div>
              </div>
              <div className="text-xs text-slate-600 flex items-center justify-between bg-white px-4 py-3 rounded-xl border border-slate-100">
                <span>Projected Savings Rate</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {simResult.current_savings_rate}% &rarr;{" "}
                  <span className="text-emerald-600">{simResult.new_savings_rate}%</span>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Educational Surplus Investment Ideas */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">Surplus Deployment Ideas</h3>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
            <ShieldAlert className="w-3.5 h-3.5" /> {insights.disclaimer}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {insights.investment_ideas.map((idea, idx) => (
            <div key={idx} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900">{idea.title}</h4>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 shrink-0">
                  {idea.risk}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{idea.why}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
