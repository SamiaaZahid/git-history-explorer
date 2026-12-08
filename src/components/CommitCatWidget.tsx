"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { subscribeAskDrawer } from "@/lib/askDrawerBus";
import type { Citation } from "@/lib/types";

interface CommitCatWidgetProps {
  /** Active repository cache ID (e.g. "owner__repo"), if one is loaded. */
  repoId?: string | null;
  /** Human-readable repository full name. */
  repoName?: string;
}

interface DrawerMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
}

const STARTER_PROMPTS = [
  "Summarize the most recent commits",
  "How are the main modules organized?",
  "Which commits state explicit reasons?",
];

/**
 * Interactive, clickable 3D "Commit Cat" mascot in the bottom-right corner
 * that toggles a grounded Ask-the-Repo Q&A drawer with quick starter prompts.
 */
export function CommitCatWidget({ repoId, repoName }: CommitCatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<DrawerMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || !repoId || loading) return;

    const userMsg: DrawerMessage = {
      id: `cat-u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/repo/${encodeURIComponent(repoId)}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = (await res.json()) as {
        answer?: string;
        citations?: Citation[];
        message?: string;
      };
      if (!res.ok || !data.answer) {
        throw new Error(data.message ?? "Failed to query repository.");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `cat-a-${Date.now() + 1}`,
          role: "assistant",
          content: data.answer ?? "",
          citations: data.citations ?? [],
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    return subscribeAskDrawer(({ question }) => {
      setOpen(true);
      if (question) {
        void submitQuestion(question);
      }
    });
  });

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <section
          aria-label="Commit Cat grounded repository assistant"
          className="w-[340px] sm:w-[390px] max-h-[500px] rounded-xl border border-electric-violet/50 bg-surface-container-low/95 backdrop-blur-xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Drawer Header */}
          <header className="px-4 py-3 border-b border-outline-variant bg-surface-container flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-secondary shrink-0" />
              <div className="min-w-0">
                <h2 className="font-title text-title-sm text-on-surface truncate">
                  Commit Cat Assistant
                </h2>
                <p className="font-mono text-mono-sm text-on-surface-variant truncate">
                  {repoId ? repoName ?? repoId : "No repository loaded"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Commit Cat drawer"
              className="w-7 h-7 rounded-md bg-surface-container-high border border-outline-variant flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
            >
              <span
                className="material-symbols-outlined text-body-md"
                aria-hidden="true"
              >
                close
              </span>
            </button>
          </header>

          {/* Drawer Body */}
          <div className="flex-1 p-3.5 overflow-y-auto flex flex-col gap-3 min-h-[200px] max-h-[320px]">
            {!repoId ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-2.5 py-6">
                <p className="font-body text-body-sm text-on-surface-variant">
                  Analyze a public GitHub repository first so Commit Cat can
                  answer questions with real commit and file citations.
                </p>
                <Link
                  href="/"
                  onClick={() => setOpen(false)}
                  className="px-3 py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm hover:bg-electric-violet transition-colors duration-state-change"
                >
                  Analyze a Repository
                </Link>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col gap-2">
                <p className="font-body text-body-sm text-on-surface-variant">
                  Ask anything about {repoName ?? repoId}. Answers cite real
                  commits and source files:
                </p>
                <div className="flex flex-col gap-1.5 pt-1">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void submitQuestion(prompt)}
                      className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant hover:border-electric-violet text-left font-body text-body-sm text-on-surface transition-colors duration-state-change"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === "user"
                      ? "self-end max-w-[85%] px-3 py-2 rounded-lg bg-primary-container border border-electric-violet/40 font-body text-body-sm text-on-primary-container"
                      : "self-start w-full p-3 rounded-lg bg-surface-container border border-outline-variant flex flex-col gap-2"
                  }
                >
                  <p className="font-body text-body-sm text-on-surface whitespace-pre-wrap">
                    {msg.content}
                  </p>
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-outline-variant/60">
                      {msg.citations.slice(0, 4).map((cit) => (
                        <Link
                          key={cit.id}
                          href={
                            cit.kind === "commit"
                              ? `/explorer?id=${encodeURIComponent(repoId)}`
                              : `/modules?id=${encodeURIComponent(repoId)}`
                          }
                          className="px-2 py-0.5 rounded-sm bg-surface-container-high border border-outline-variant hover:border-secondary font-mono text-mono-sm text-secondary truncate max-w-[160px]"
                          title={cit.snippet}
                        >
                          {cit.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}

            {error && (
              <p className="font-mono text-mono-sm text-error">{error}</p>
            )}
          </div>

          {/* Drawer Input */}
          {repoId && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitQuestion(input);
              }}
              className="p-3 border-t border-outline-variant bg-surface flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Commit Cat..."
                aria-label="Ask Commit Cat"
                className="flex-1 px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant text-on-surface font-body text-body-sm placeholder:text-on-surface-variant focus:border-electric-violet focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="px-3 py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm hover:bg-electric-violet disabled:opacity-50 transition-colors duration-state-change"
              >
                {loading ? "..." : "Ask"}
              </button>
            </form>
          )}
        </section>
      )}

      {/* Clickable 3D Commit Cat Mascot Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? "Close Commit Cat assistant" : "Open Commit Cat assistant"}
        className="group relative flex items-center gap-2.5 p-2.5 pr-3.5 rounded-2xl bg-surface-container-high/90 border border-electric-violet/60 shadow-xl backdrop-blur-md hover:border-secondary transition-transform duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet animate-commit-cat"
      >
        <div
          className="w-11 h-11 rounded-xl bg-gradient-to-br from-primary-container to-surface-container border border-secondary/40 flex items-center justify-center shadow-inner"
          aria-hidden="true"
        >
          {/* 3D-shaded SVG Commit Cat */}
          <svg
            viewBox="0 0 64 64"
            className="w-9 h-9"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="catHead3d" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#8B5CF6" />
                <stop offset="100%" stopColor="#3B2B72" />
              </linearGradient>
              <linearGradient id="catVisor3d" x1="18" y1="28" x2="46" y2="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#22D3EE" />
                <stop offset="100%" stopColor="#0EA5E9" />
              </linearGradient>
            </defs>
            {/* Left & Right Ears */}
            <path d="M16 26 L13 10 L26 19 Z" fill="#6D28D9" stroke="#C4B5FD" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M48 26 L51 10 L38 19 Z" fill="#5B21B6" stroke="#C4B5FD" strokeWidth="1.5" strokeLinejoin="round" />
            {/* 3D Head Sphere */}
            <ellipse cx="32" cy="35" rx="19" ry="16" fill="url(#catHead3d)" stroke="#DDD6FE" strokeWidth="1.5" />
            {/* Glowing Visor */}
            <rect x="18" y="27" width="28" height="10" rx="5" fill="#0A0A0F" stroke="url(#catVisor3d)" strokeWidth="1.5" />
            {/* Eyes */}
            <circle cx="26" cy="32" r="2.5" fill="#22D3EE" />
            <circle cx="38" cy="32" r="2.5" fill="#22D3EE" />
            {/* Whiskers */}
            <path d="M11 35 L18 35 M12 39 L18 38" stroke="#A5F3FC" strokeWidth="1.3" strokeLinecap="round" />
            <path d="M53 35 L46 35 M52 39 L46 38" stroke="#A5F3FC" strokeWidth="1.3" strokeLinecap="round" />
            {/* Commit Node Collar */}
            <line x1="22" y1="50" x2="42" y2="50" stroke="#22D3EE" strokeWidth="2" strokeLinecap="round" />
            <circle cx="32" cy="50" r="3" fill="#0A0A0F" stroke="#22D3EE" strokeWidth="2" />
          </svg>
        </div>
        <div className="flex flex-col items-start text-left">
          <span className="font-label text-label-sm text-on-surface">
            Commit Cat
          </span>
          <span className="font-mono text-mono-sm text-secondary">
            Ask Repo
          </span>
        </div>
      </button>
    </div>
  );
}
