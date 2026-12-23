"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Mic, MicOff, Send, Volume2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR, todayISO } from "@/lib/format";
import type { Group, VoiceParseResponse } from "@/lib/types";

interface VoiceAssistantModalProps {
  open: boolean;
  groups: Group[];
  onClose: () => void;
  onExpenseSaved: () => Promise<void>;
}

const EXAMPLE_COMMANDS = [
  "Aaj 200 rupaye sabzi ke liye UPI se diye",
  "Add 1500 groceries in Flat 302 split equally",
  "I spent 500 on fuel today",
  "How much did I spend on food this month?",
  "What's my balance in Flat 302 group?",
];

export default function VoiceAssistantModal({
  open,
  groups,
  onClose,
  onExpenseSaved,
}: VoiceAssistantModalProps) {
  const [transcript, setTranscript] = useState("");
  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [result, setResult] = useState<VoiceParseResponse | null>(null);
  const [error, setError] = useState("");
  // Editable parsed preview fields before confirming save
  const [previewGroupId, setPreviewGroupId] = useState<number | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      setListening(false);
    }
  }, [open]);

  if (!open) return null;

  const speak = (text: string) => {
    if (!speakReplies || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    window.speechSynthesis.speak(utter);
  };

  const runParse = async (textToParse: string) => {
    const clean = textToParse.trim();
    if (!clean) return;
    setParsing(true);
    setError("");
    setResult(null);
    try {
      const res = await apiFetch<VoiceParseResponse>("/api/voice/parse", {
        method: "POST",
        body: JSON.stringify({ transcript: clean }),
      });
      setResult(res);
      setPreviewGroupId(res.group_id ?? null);
      speak(res.response_text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not understand command");
    } finally {
      setParsing(false);
    }
  };

  const toggleMic = () => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Speech recognition is not supported in this browser. Type a Hinglish or English command below!");
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript || "";
      setTranscript(spoken);
      runParse(spoken);
    };
    rec.onerror = () => {
      setListening(false);
      setError("Microphone unavailable or permission denied. You can still type your command below.");
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setError("");
    setListening(true);
    rec.start();
  };

  const handleConfirmSave = async () => {
    if (!result || result.intent !== "log_expense" || !result.amount) return;
    setSaving(true);
    setError("");
    try {
      await apiFetch("/api/expenses", {
        method: "POST",
        body: JSON.stringify({
          amount: result.amount,
          category: result.category || "Other",
          date: result.date || todayISO(),
          payment_mode: result.payment_mode || "UPI",
          note: result.note || transcript,
          source: "voice",
          group_id: previewGroupId,
          split_type: previewGroupId ? "equal" : "personal",
        }),
      });
      await onExpenseSaved();
      speak("Expense saved to SpendWise.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save voice expense");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                3-Second Voice Assistant
              </h3>
              <p className="text-xs text-slate-500">
                Log expenses or ask balance queries in English &amp; Hinglish
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSpeakReplies((v) => !v)}
              title="Toggle voice replies"
              className={`p-2 rounded-xl border text-xs ${
                speakReplies
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-slate-50 border-slate-200 text-slate-400"
              }`}
            >
              <Volume2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mic + Text Input */}
        <div className="flex flex-col items-center gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-4">
          <button
            type="button"
            onClick={toggleMic}
            className={`w-16 h-16 rounded-full flex items-center justify-center text-white shadow-lg transition ${
              listening
                ? "bg-red-500 animate-pulse shadow-red-500/30"
                : "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30"
            }`}
          >
            {listening ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
          </button>
          <span className="text-xs font-medium text-slate-600">
            {listening ? "Listening... speak now" : "Tap mic or type your voice command"}
          </span>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runParse(transcript);
            }}
            className="w-full flex gap-2"
          >
            <input
              type="text"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="e.g. Aaj 200 rupaye sabzi ke liye UPI se diye"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={parsing || !transcript.trim()}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              {parsing ? "..." : "Parse"}
            </button>
          </form>
        </div>

        {/* Example Hinglish & English Chips */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Try saying or clicking:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => {
                  setTranscript(cmd);
                  runParse(cmd);
                }}
                className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 transition border border-slate-200"
              >
                &ldquo;{cmd}&rdquo;
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        {/* Parsed Output Card */}
        {result && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
            <p className="text-sm font-semibold text-emerald-950">{result.response_text}</p>

            {result.intent === "log_expense" && result.amount && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-white rounded-xl p-2 border border-emerald-100">
                    <span className="text-slate-400 block text-[10px]">Amount</span>
                    <strong className="text-slate-900">{formatINR(result.amount)}</strong>
                  </div>
                  <div className="bg-white rounded-xl p-2 border border-emerald-100">
                    <span className="text-slate-400 block text-[10px]">Category</span>
                    <strong className="text-slate-900">{result.category}</strong>
                  </div>
                  <div className="bg-white rounded-xl p-2 border border-emerald-100">
                    <span className="text-slate-400 block text-[10px]">Mode</span>
                    <strong className="text-slate-900">{result.payment_mode}</strong>
                  </div>
                  <div className="bg-white rounded-xl p-2 border border-emerald-100">
                    <span className="text-slate-400 block text-[10px]">Date</span>
                    <strong className="text-slate-900">{result.date}</strong>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <select
                    value={previewGroupId ?? ""}
                    onChange={(e) =>
                      setPreviewGroupId(e.target.value ? Number(e.target.value) : null)
                    }
                    className="px-3 py-2 rounded-xl border border-emerald-200 bg-white text-xs font-medium"
                  >
                    <option value="">Personal Expense</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        Split equally in {g.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleConfirmSave}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {saving ? "Saving..." : "Confirm & Save Expense"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
