"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { subscribeAskDrawer } from "@/lib/askDrawerBus";
import { useAnimationsEnabled } from "@/lib/useAnimationsEnabled";
import type { Citation } from "@/lib/types";
import type { CommitCatState } from "./CommitCat3D";

const LazyCommitCatCanvas = dynamic(() => import("./CommitCat3D"), {
  ssr: false,
});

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

class WebGLErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function Fallback2DCat() {
  return (
    <svg
      viewBox="0 0 64 64"
      className="w-16 h-16"
      fill="none"
      aria-hidden="true"
    >
      <path d="M16 26 L13 10 L26 19 Z" fill="#6D28D9" stroke="#C4B5FD" strokeWidth="1.5" />
      <path d="M48 26 L51 10 L38 19 Z" fill="#5B21B6" stroke="#C4B5FD" strokeWidth="1.5" />
      <ellipse cx="32" cy="36" rx="18" ry="15" fill="#8B5CF6" stroke="#DDD6FE" strokeWidth="1.5" />
      <rect x="19" y="28" width="26" height="9" rx="4.5" fill="#0A0A0F" stroke="#22D3EE" strokeWidth="1.5" />
      <circle cx="26" cy="32.5" r="2.5" fill="#22D3EE" />
      <circle cx="38" cy="32.5" r="2.5" fill="#22D3EE" />
      <circle cx="32" cy="51" r="3" fill="#22D3EE" />
    </svg>
  );
}

function detectWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

/**
 * Interactive, clickable 3D "Commit Cat" mascot in the bottom-right corner
 * that toggles a grounded Ask-the-Repo Q&A drawer with quick starter prompts.
 */
export function CommitCatWidget({ repoId, repoName }: CommitCatWidgetProps) {
  const { animationsEnabled, toggleAnimations } = useAnimationsEnabled();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<DrawerMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [catState, setCatState] = useState<CommitCatState>("idle");
  const [hopNonce, setHopNonce] = useState(0);
  const [cursorOffset, setCursorOffset] = useState({ x: 0, y: 0 });
  const [showBubble, setShowBubble] = useState(false);
  const [webglReady, setWebglReady] = useState(false);
  const [isVisible, setIsVisible] = useState(true);

  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setWebglReady(detectWebGL());
    try {
      if (!localStorage.getItem(BUBBLE_DISMISSED_KEY)) {
        setShowBubble(true);
      }
    } catch {
      setShowBubble(true);
    }
  }, []);

  // Render 3D canvas only while visible on screen and tab is active
  useEffect(() => {
    const onVis = () =>
      setIsVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);

    let observer: IntersectionObserver | null = null;
    if (buttonRef.current && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsVisible(
              entry.isIntersecting && document.visibilityState === "visible"
            );
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(buttonRef.current);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVis);
      observer?.disconnect();
    };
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
    setCatState("thinking");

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

      if (
        citations.length === 0 ||
        /not enough evidence/i.test(data.answer ?? "")
      ) {
        setCatState("shrug");
      } else {
        setCatState("success");
      }
      setTimeout(() => setCatState("idle"), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed.");
      setCatState("shrug");
      setTimeout(() => setCatState("idle"), 1800);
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
    setHopNonce((n) => n + 1);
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

      <div className="fixed bottom-3 right-3 z-50 flex flex-col items-end gap-2 pointer-events-none">
        {open && (
          <section
            aria-label="Ask the repository drawer"
            className="pointer-events-auto w-[340px] sm:w-[410px] max-h-[520px] rounded-2xl border border-white/[0.12] bg-[#0D0E18]/90 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden"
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
                  onClick={() => setOpen(false)}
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
              className="flex-1 p-3.5 overflow-y-auto overscroll-contain flex flex-col gap-3 min-h-[220px] max-h-[340px]"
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

        {/* Glowing Circular Chat Trigger + Lying 3D Commit Cat */}
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={handleToggleOpen}
            aria-expanded={open}
            aria-label={open ? "Close Ask the Repository" : "Open Ask the Repository"}
            className="pointer-events-auto mb-2 w-12 h-12 rounded-full bg-gradient-to-br from-secondary to-electric-violet text-white flex items-center justify-center shadow-[0_0_24px_rgba(34,211,238,0.45),0_0_16px_rgba(139,92,246,0.45)] ring-1 ring-white/25 hover:scale-105 transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary cursor-pointer"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              {open ? "close" : "chat_spark"}
            </span>
          </button>

          <button
            ref={buttonRef}
            type="button"
            onClick={handleToggleOpen}
            onMouseEnter={() => {
              if (catState === "idle") setCatState("hover");
            }}
            onMouseLeave={() => {
              if (catState === "hover") setCatState("idle");
            }}
            aria-expanded={open}
            aria-label="Ask the repository"
            className="pointer-events-auto relative w-[112px] h-[80px] sm:w-[128px] sm:h-[90px] rounded-2xl flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer transition-transform duration-200 hover:scale-105"
          >
            {webglReady && isVisible ? (
              <WebGLErrorBoundary fallback={<Fallback2DCat />}>
                <LazyCommitCatCanvas
                  state={catState}
                  animationsEnabled={animationsEnabled}
                  hopNonce={hopNonce}
                  cursorOffset={cursorOffset}
                />
              </WebGLErrorBoundary>
            ) : (
              <Fallback2DCat />
            )}
          </button>
        </div>
      </div>
    </>
  );
}
