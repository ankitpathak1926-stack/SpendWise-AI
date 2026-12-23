"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import SpendWiseAppPopup from "@/components/SpendWiseAppPopup";
import { apiFetch, setStoredToken } from "@/lib/api";
import type { User } from "@/lib/types";

interface AuthGateProps {
  onAuthenticated: (user: User) => void;
}

export default function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [appPopupOpen, setAppPopupOpen] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [upiId, setUpiId] = useState("");
  const [monthlyIncome, setMonthlyIncome] = useState("50000");
  const [password, setPassword] = useState("");

  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaSvg, setCaptchaSvg] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const loadCaptcha = useCallback(async () => {
    setLoadingCaptcha(true);
    try {
      const data = await apiFetch<{ captcha_token: string; svg_data_uri: string }>(
        "/api/auth/captcha"
      );
      setCaptchaToken(data.captcha_token);
      setCaptchaSvg(data.svg_data_uri);
      setCaptchaAnswer("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load CAPTCHA");
    } finally {
      setLoadingCaptcha(false);
    }
  }, []);

  useEffect(() => {
    loadCaptcha();
  }, [loadCaptcha]);

  const switchMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        const res = await apiFetch<{ token: string; user: User }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            identifier,
            password,
            captcha_token: captchaToken,
            captcha_answer: captchaAnswer,
          }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ token: string; user: User }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            phone: phone || null,
            upi_id: upiId || null,
            monthly_income: Number(monthlyIncome || 0),
            password,
            captcha_token: captchaToken,
            captcha_answer: captchaAnswer,
          }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
      loadCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-emerald-50 via-white to-slate-100 flex items-center justify-center p-4 sm:p-6 lg:p-10">
      {/* Animated Ambient Background Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-emerald-200/45 blur-3xl animate-float-slow"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -right-20 w-[26rem] h-[26rem] rounded-full bg-teal-200/40 blur-3xl animate-float-reverse"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-indigo-100/40 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left Side: Animated SpendWise App Popup + Intro */}
        <div className="lg:col-span-6 space-y-5">
          <div className="animate-fade-slide-up space-y-2.5">
            <div className="inline-flex items-center gap-2 bg-white/90 backdrop-blur border border-emerald-200 shadow-sm px-3.5 py-1.5 rounded-full">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-semibold text-emerald-800 tracking-wide uppercase">
                Personal + Flatmate Finance Hub
              </span>
            </div>

            {appPopupOpen && (
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug">
                Know where your money goes —{" "}
                <span className="text-emerald-600">inside SpendWise</span>
              </h1>
            )}
          </div>

          <SpendWiseAppPopup
            open={appPopupOpen}
            onClose={() => setAppPopupOpen(false)}
            onReopen={() => setAppPopupOpen(true)}
            mode={mode}
            onSwitchMode={switchMode}
          />
        </div>

        {/* Right Side: Animated Sign In & Create Account Card */}
        <div className="lg:col-span-6 animate-fade-slide-up">
          <div className="bg-white/95 backdrop-blur-xl rounded-3xl border border-slate-200/90 shadow-2xl shadow-slate-900/10 p-6 sm:p-8 transition-all duration-300">
            {/* Header & Animated Mode Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white font-extrabold text-lg flex items-center justify-center shadow-lg shadow-emerald-600/25">
                  SW
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 flex items-center gap-1.5">
                    {mode === "login" ? "Welcome back" : "Create account"}
                    <Sparkles className="w-4 h-4 text-emerald-500" />
                  </h2>
                  <p className="text-xs text-slate-500">
                    {mode === "login"
                      ? "Sign in to your SpendWise workspace"
                      : "Start tracking & splitting bills in 30 seconds"}
                  </p>
                </div>
              </div>

              {/* Sliding Segmented Toggle */}
              <div className="relative grid grid-cols-2 bg-slate-100 p-1 rounded-xl w-full sm:w-56 shrink-0">
                <span
                  aria-hidden="true"
                  className={`absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-white shadow-sm transition-transform duration-300 ease-out ${
                    mode === "register" ? "translate-x-full" : "translate-x-0"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className={`relative z-10 py-1.5 text-xs font-semibold rounded-lg transition-colors duration-200 ${
                    mode === "login"
                      ? "text-slate-900"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  className={`relative z-10 py-1.5 text-xs font-semibold rounded-lg transition-colors duration-200 ${
                    mode === "register"
                      ? "text-slate-900"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Create Account
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div key={mode} className="animate-form-switch space-y-4">
                {mode === "register" ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Ravi Kumar"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-400"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Email Address
                        </label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="ravi@example.com"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-400"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Mobile (optional)
                        </label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="9876543210"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-400"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          UPI ID (for settlements)
                        </label>
                        <input
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder="ravi@okicici"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-400"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Monthly Income (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={monthlyIncome}
                          onChange={(e) => setMonthlyIncome(e.target.value)}
                          placeholder="50000"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-400"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email or Mobile Number
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="ravi@example.com or 9876543210"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-400"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 transition"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* CAPTCHA Verification Box */}
              <div className="bg-slate-50/90 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Human Verification (CAPTCHA)
                  </span>
                  <button
                    type="button"
                    onClick={loadCaptcha}
                    disabled={loadingCaptcha}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 transition"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingCaptcha ? "animate-spin" : ""}`}
                    />
                    New challenge
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  {captchaSvg ? (
                    <img
                      src={captchaSvg}
                      alt="Math security challenge"
                      className="h-12 w-44 rounded-xl border border-emerald-200 bg-emerald-50 object-contain shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-44 rounded-xl bg-slate-200 animate-pulse shrink-0" />
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={captchaAnswer}
                    onChange={(e) => setCaptchaAnswer(e.target.value)}
                    placeholder="Answer"
                    aria-label="CAPTCHA answer"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="animate-form-switch text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !captchaToken}
                className="group w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-60 text-white font-semibold text-sm shadow-lg shadow-emerald-600/25 transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2"
              >
                <span>
                  {submitting
                    ? "Verifying..."
                    : mode === "login"
                    ? "Verify & Sign In"
                    : "Verify & Create Free Workspace"}
                </span>
                {!submitting && (
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                )}
              </button>

              {mode === "register" && (
                <p className="text-[11px] text-center text-slate-500">
                  New accounts come pre-loaded with a sample <strong>Flat 302</strong>{" "}
                  5-roommate group &amp; starter expenses so you can explore right away.
                </p>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
