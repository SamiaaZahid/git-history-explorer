"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { subscribeAskDrawer } from "@/lib/askDrawerBus";
import { useAnimationsEnabled } from "@/lib/useAnimationsEnabled";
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

const BUBBLE_DISMISSED_KEY = "git-explorer:catBubbleDismissed";

/**
 * Cute blinking cat face only inside a neat circular badge.
 */
function BlinkingCatFace({
  animationsEnabled,
  cursorOffset,
  isOpen,
}: {
  animationsEnabled: boolean;
  cursorOffset: { x: number; y: number };
  isOpen: boolean;
}) {
  const eyeShiftX = cursorOffset.x * 1.4;
  const eyeShiftY = cursorOffset.y * 1.1;

  return (
    <svg
      viewBox="0 0 64 64"
      className="w-11 h-11"
      fill="none"
      aria-hidden="true"
    >
      {/* Cat Ears */}
      <path
        d="M15 27 L12 11 L26 20 Z"
        fill="#6D28D9"
        stroke="#C4B5FD"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M49 27 L52 11 L38 20 Z"
        fill="#6D28D9"
        stroke="#C4B5FD"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M17 24 L15 15 L23 20 Z" fill="#22D3EE" fillOpacity="0.45" />
      <path d="M47 24 L49 15 L41 20 Z" fill="#22D3EE" fillOpacity="0.45" />

      {/* Cat Head */}
      <ellipse
        cx="32"
        cy="37"
        rx="20"
        ry="17"
        fill="#1B1836"
        stroke={isOpen ? "#22D3EE" : "#A78BFA"}
        strokeWidth="1.8"
      />

      {/* Blinking Cyan Eyes */}
      <g
        style={{
          transform: `translate(${eyeShiftX}px, ${eyeShiftY}px)`,
        }}
      >
        <ellipse
          cx="24.5"
          cy="35"
          rx="3.1"
          ry="3.6"
          fill="#22D3EE"
          className={animationsEnabled ? "animate-cat-blink" : ""}
        />
        <ellipse
          cx="39.5"
          cy="35"
          rx="3.1"
          ry="3.6"
          fill="#22D3EE"
          className={animationsEnabled ? "animate-cat-blink" : ""}
        />
        <circle cx="25.4" cy="33.8" r="1" fill="#FFFFFF" />
        <circle cx="40.4" cy="33.8" r="1" fill="#FFFFFF" />
      </g>

      {/* Cute Nose & Smile */}
      <path d="M30 41 L34 41 L32 43.5 Z" fill="#F472B6" />
      <path
        d="M28.5 45.2 Q32 47.5 35.5 45.2"
        stroke="#DDD6FE"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Whiskers */}
      <path
        d="M11 37 L18 38 M11 42 L18 41.5 M53 37 L46 38 M53 42 L46 41.5"
        stroke="#A78BFA"
        strokeOpacity="0.7"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Single floating chatbot trigger (cute blinking cat face badge) in the bottom-right corner
 * that toggles the grounded Ask-the-Repo Q&A drawer.
 */
export function CommitCatWidget({ repoId, repoName }: CommitCatWidgetProps) {
  const { animationsEnabled, toggleAnimations } = useAnimationsEnabled();
  const [open, setOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<DrawerMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cursorOffset, setCursorOffset] = useState({ x: 0, y: 0 });
  const [showBubble, setShowBubble] = useState(false);

  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      if (!localStorage.getItem(BUBBLE_DISMISSED_KEY)) {
        setShowBubble(true);
      }
    } catch {
      setShowBubble(true);
    }
  }, []);

  // Track cursor smoothly relative to the cat button
  useEffect(() => {
    if (!animationsEnabled) return;
    const onMove = (e: MouseEvent) => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (e.clientX - cx) / 360;
      const dy = (e.clientY - cy) / 360;
      setCursorOffset({
        x: Math.max(-1, Math.min(1, dx)),
        y: Math.max(-1, Math.min(1, dy)),
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [animationsEnabled]);

  const dismissBubble = () => {
    setShowBubble(false);
    try {
      localStorage.setItem(BUBBLE_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  };

  const submitQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || !repoId || loading) return;

    dismissBubble();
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
        throw new Error(data.message ?? "Could not answer that question right now.");
      }

      const citations = data.citations ?? [];
      setMessages((prev) => [
        ...prev,
        {
          id: `cat-a-${Date.now() + 1}`,
          role: "assistant",
          content: data.answer ?? "",
          citations,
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
      dismissBubble();
      setOpen(true);
      if (question) {
        void submitQuestion(question);
      }
    });
  });

  const handleToggleOpen = () => {
    dismissBubble();
    setOpen((prev) => !prev);
  };

  return (
    <>
      {/* Translucent faded backdrop when drawer is open */}
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-[#07080F]/55 backdrop-blur-[2px] transition-opacity duration-200"
        />
      )}

      <div
        className={
          open && isExpanded
            ? "fixed inset-4 sm:inset-6 z-50 flex flex-col items-end gap-2 pointer-events-none"
            : "fixed bottom-6 right-6 z-50 flex flex-col items-end gap-2 pointer-events-none"
        }
      >
        {open && (
          <section
            aria-label="Ask the repository drawer"
            className={
              isExpanded
                ? "pointer-events-auto w-full h-full rounded-2xl border border-white/[0.14] bg-[#0D0E18]/95 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.72),inset_0_1px_0_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden"
                : "pointer-events-auto w-[340px] sm:w-[410px] max-h-[520px] rounded-2xl border border-white/[0.12] bg-[#0D0E18]/90 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden"
            }
          >
            {/* Cyan-to-Violet Gradient Drawer Header */}
            <header className="px-4 py-3 bg-gradient-to-r from-secondary/90 via-[#5B6CF9]/90 to-electric-violet/90 border-b border-white/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)] shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-title text-title-sm text-white truncate">
                    Ask the Repository
                  </h2>
                  <p className="font-mono text-[11px] text-white/85 truncate">
                    Grounded in commits &amp; files
                    {repoId ? ` • ${repoName ?? repoId}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleAnimations}
                  className="px-2 py-1 rounded-md bg-black/25 border border-white/20 font-mono text-[11px] text-white/90 hover:bg-black/40 transition-colors"
                  title="Toggle 3D and motion animations"
                >
                  {animationsEnabled ? "Motion: On" : "Motion: Off"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsExpanded((prev) => !prev)}
                  aria-label={
                    isExpanded
                      ? "Collapse chat drawer"
                      : "Expand chat to full window"
                  }
                  title={isExpanded ? "Compact drawer" : "Full window"}
                  className="w-7 h-7 rounded-md bg-black/25 border border-white/20 flex items-center justify-center text-white/90 hover:bg-black/40 transition-colors duration-state-change"
                >
                  <span
                    className="material-symbols-outlined text-body-md"
                    aria-hidden="true"
                  >
                    {isExpanded ? "close_fullscreen" : "open_in_full"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setIsExpanded(false);
                  }}
                  aria-label="Close Ask drawer"
                  className="w-7 h-7 rounded-md bg-black/25 border border-white/20 flex items-center justify-center text-white/90 hover:bg-black/40 transition-colors duration-state-change"
                >
                  <span
                    className="material-symbols-outlined text-body-md"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </button>
              </div>
            </header>

            {/* Drawer Body with Isolated Inner Scroll */}
            <div
              onWheel={(e) => e.stopPropagation()}
              className={`flex-1 p-3.5 overflow-y-auto overscroll-contain flex flex-col gap-3 min-h-[220px] ${
                isExpanded ? "max-h-none" : "max-h-[340px]"
              }`}
            >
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
                  Choose a Repository
                </Link>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col gap-2">
                <p className="font-body text-body-sm text-on-surface-variant">
                  Ask anything about {repoName ?? repoId}. Every answer cites
                  real commits and source files:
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
                      ? "self-end max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-sm bg-gradient-to-r from-secondary to-electric-violet text-white shadow-md font-body text-body-sm"
                      : "self-start w-full p-3 rounded-xl bg-white/[0.045] border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] flex flex-col gap-2"
                  }
                >
                  <p
                    className={`font-body text-body-sm whitespace-pre-wrap ${
                      msg.role === "user" ? "text-white" : "text-on-surface"
                    }`}
                  >
                    {msg.content}
                  </p>
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-white/[0.08]">
                      {msg.citations.slice(0, 4).map((cit) => (
                        <Link
                          key={cit.id}
                          href={
                            cit.kind === "commit"
                              ? `/explorer?id=${encodeURIComponent(repoId)}`
                              : `/modules?id=${encodeURIComponent(repoId)}`
                          }
                          className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] hover:border-secondary font-mono text-mono-sm text-secondary truncate max-w-[170px] transition-colors"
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

            {loading && (
              <div
                aria-label="Thinking"
                className="self-start px-3.5 py-2.5 rounded-lg bg-surface-container border border-white/[0.08] inline-flex items-center gap-1.5"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-typing-dot-1" />
                <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-typing-dot-2" />
                <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-typing-dot-3" />
              </div>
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
                placeholder="Ask about commits, files, or structure..."
                aria-label="Ask the repository"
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

        {/* One-time speech bubble */}
        {showBubble && !open && (
          <div className="pointer-events-auto px-3 py-1.5 rounded-lg bg-[#121320]/90 backdrop-blur-md border border-secondary/50 shadow-lg font-body text-body-sm text-on-surface">
            Ask me about this repository
          </div>
        )}

        {/* Single Cute Blinking Cat Face Trigger */}
        <button
          ref={buttonRef}
          type="button"
          onClick={handleToggleOpen}
          aria-expanded={open}
          aria-label={open ? "Close Ask the Repository" : "Open Ask the Repository"}
          className="pointer-events-auto relative w-16 h-16 rounded-full bg-gradient-to-br from-[#191B2D]/95 to-[#121320]/95 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-[0_0_26px_rgba(34,211,238,0.35),0_0_18px_rgba(139,92,246,0.4)] hover:scale-105 hover:border-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer transition-transform duration-200"
        >
          <BlinkingCatFace
            animationsEnabled={animationsEnabled}
            cursorOffset={cursorOffset}
            isOpen={open}
          />
        </button>
      </div>
    </>
  );
}
