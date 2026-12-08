"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useActiveRepoId } from "@/lib/useActiveRepoId";
import type { ChatMessage, Citation, RepoSummary } from "@/lib/types";

const DEFAULT_SUGGESTIONS = [
  "What are the main modules and how do they depend on each other?",
  "What were the most recent commits and which files did they touch?",
  "Which commits include explicit reasons in their commit messages?",
  "How is the source code organized on the default branch?",
];

/**
 * Ask the Repo AI conversation view with clickable commit/file citations (/ask).
 * Queries POST /api/repo/[id]/ask for grounded answers.
 */
export function AskView() {
  const { repoId, resolving } = useActiveRepoId();
  const [repo, setRepo] = useState<RepoSummary | null>(null);
  const [loadingRepo, setLoadingRepo] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  useEffect(() => {
    if (!repoId) return;
    let cancelled = false;
    setLoadingRepo(true);

    fetch(`/api/repo/${encodeURIComponent(repoId)}/commits?limit=1`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { summary?: RepoSummary } | null) => {
        if (!cancelled && data?.summary) {
          setRepo(data.summary);
        }
      })
      .catch(() => {
        if (!cancelled) setRepo(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingRepo(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const allCitations = useMemo(() => {
    const list: Citation[] = [];
    messages.forEach((m) => {
      if (m.citations) list.push(...m.citations);
    });
    return list;
  }, [messages]);

  const [selectedCitationId, setSelectedCitationId] = useState<string>("");

  const activeCitation = useMemo(
    () =>
      allCitations.find((c) => c.id === selectedCitationId) ??
      allCitations[0] ??
      null,
    [allCitations, selectedCitationId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || !repoId || asking) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: new Date().toLocaleTimeString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue("");
    setAsking(true);
    setAskError(null);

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
        throw new Error(data.message ?? "Failed to get repository answer.");
      }

      const assistantReply: ChatMessage = {
        id: `assistant-${Date.now() + 1}`,
        role: "assistant",
        content: data.answer,
        timestamp: new Date().toLocaleTimeString(),
        citations: data.citations ?? [],
      };
      setMessages((prev) => [...prev, assistantReply]);
      if (data.citations && data.citations[0]) {
        setSelectedCitationId(data.citations[0].id);
      }
    } catch (err) {
      setAskError(
        err instanceof Error ? err.message : "Failed to query repository."
      );
    } finally {
      setAsking(false);
    }
  };

  if (resolving || loadingRepo) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
        Loading repository context...
      </div>
    );
  }

  if (!repoId) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
        <span
          className="material-symbols-outlined text-headline-lg text-on-surface-variant"
          aria-hidden="true"
        >
          auto_awesome
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          No repository analyzed yet
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          Analyze a public GitHub repository first to ask questions grounded in
          real commits and source files.
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
        >
          Analyze a Repository
        </Link>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-screen">
      {/* Centre: Chat Conversation */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="px-gutter-lg py-gutter-md border-b border-outline-variant bg-surface/80 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="font-headline text-headline-md text-on-surface">
              Ask the Repo
            </h1>
            <span className="font-mono text-mono-sm text-secondary tabular-nums">
              {repo
                ? `Grounded in ${repo.totalCommits.toLocaleString()} commits`
                : "Grounded in local Git cache"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setAskError(null);
            }}
            className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-electric-violet transition-colors duration-state-change"
          >
            New thread
          </button>
        </header>

        {/* Messages Thread */}
        <div className="flex-1 p-gutter-lg flex flex-col gap-6 overflow-y-auto max-w-4xl w-full mx-auto">
          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-5 py-12">
              <div className="w-12 h-12 rounded-lg bg-primary-container border border-electric-violet/50 flex items-center justify-center text-on-primary-container">
                <span
                  className="material-symbols-outlined text-headline-md"
                  aria-hidden="true"
                >
                  auto_awesome
                </span>
              </div>
              <div className="flex flex-col gap-1.5 max-w-md">
                <h2 className="font-title text-title-md text-on-surface">
                  Ask a question about {repo?.fullName ?? repoId}
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Every answer cites real commit hashes and source files from
                  the indexed repository.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-xl">
                {DEFAULT_SUGGESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => setInputValue(question)}
                    className="p-3 rounded-md bg-surface-container-low border border-outline-variant hover:border-electric-violet text-left font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-xl px-5 py-3.5 rounded-lg bg-primary-container border border-electric-violet/50 text-on-primary-container">
                      <p className="font-body text-body-md">{msg.content}</p>
                    </div>
                  </div>
                );
              }

              const citations = msg.citations ?? [];
              return (
                <article
                  key={msg.id}
                  className="p-6 rounded-lg bg-surface-container-low/80 backdrop-blur-md border border-outline-variant flex flex-col gap-4"
                >
                  <header className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="material-symbols-outlined text-secondary text-title-md"
                        aria-hidden="true"
                      >
                        auto_awesome
                      </span>
                      <span className="font-label text-label-lg text-on-surface">
                        Repository Answer
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                      {citations.length}{" "}
                      {citations.length === 1 ? "citation" : "citations"}
                    </span>
                  </header>

                  <p className="font-body text-body-md text-on-surface-variant text-pretty whitespace-pre-wrap">
                    {msg.content}
                  </p>

                  {citations.length > 0 && (
                    <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center gap-2">
                      <span className="font-label text-label-sm text-on-surface-variant mr-1">
                        Sources:
                      </span>
                      {citations.map((cit) => {
                        const isSelected = activeCitation?.id === cit.id;
                        const isCommit = cit.kind === "commit";
                        return (
                          <button
                            key={cit.id}
                            type="button"
                            onClick={() => setSelectedCitationId(cit.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border font-mono text-mono-sm transition-colors duration-state-change ${
                              isCommit
                                ? isSelected
                                  ? "bg-primary-container border-electric-violet text-on-primary-container"
                                  : "bg-primary-container/70 border-electric-violet/40 text-on-primary-container hover:border-electric-violet"
                                : isSelected
                                ? "bg-secondary-container border-secondary text-on-secondary-container"
                                : "bg-secondary-container/70 border-secondary/40 text-on-secondary-container hover:border-secondary"
                            }`}
                          >
                            <span
                              className="material-symbols-outlined text-body-sm"
                              aria-hidden="true"
                            >
                              {isCommit ? "commit" : "description"}
                            </span>
                            <span>{cit.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })
          )}

          {askError && (
            <div className="p-4 rounded-md bg-error/10 border border-error/40 font-mono text-mono-sm text-error">
              {askError}
            </div>
          )}

          {asking && (
            <div
              aria-label="Thinking"
              className="self-start px-4 py-3 rounded-lg bg-surface-container border border-white/[0.08] inline-flex items-center gap-1.5"
            >
              <span className="w-2 h-2 rounded-full bg-secondary animate-typing-dot-1" />
              <span className="w-2 h-2 rounded-full bg-secondary animate-typing-dot-2" />
              <span className="w-2 h-2 rounded-full bg-secondary animate-typing-dot-3" />
            </div>
          )}
        </div>

        {/* Prompt Input Bar */}
        <footer className="p-gutter-lg border-t border-outline-variant bg-surface/80 backdrop-blur-md">
          <form
            onSubmit={handleSubmit}
            className="max-w-4xl mx-auto flex items-center gap-3"
          >
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask about architecture, recent commits, or why a file changed..."
              className="flex-1 px-4 py-3 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-md placeholder:text-on-surface-variant focus:border-electric-violet focus:ring-1 focus:ring-electric-violet focus:outline-none"
            />
            <button
              type="submit"
              disabled={asking || !inputValue.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet disabled:opacity-50 transition-colors duration-state-change shrink-0"
            >
              <span
                className="material-symbols-outlined text-title-md"
                aria-hidden="true"
              >
                auto_awesome
              </span>
              <span>{asking ? "Asking..." : "Ask Repo"}</span>
            </button>
          </form>
        </footer>
      </main>

      {/* Right: Citation Inspector Panel */}
      <aside className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-outline-variant bg-surface-container-low/90 backdrop-blur-md p-6 flex flex-col gap-5">
        {activeCitation ? (
          <>
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-secondary">
                Citation inspector
              </span>
              <span
                className={`px-2 py-0.5 rounded-sm border font-mono text-mono-sm ${
                  activeCitation.kind === "commit"
                    ? "bg-primary-container border-electric-violet/40 text-on-primary-container"
                    : "bg-secondary-container border-secondary/40 text-on-secondary-container"
                }`}
              >
                {activeCitation.label}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <h2 className="font-title text-title-md text-on-surface break-all">
                {activeCitation.ref}
              </h2>
              {activeCitation.lineRange && (
                <p className="font-mono text-mono-sm text-on-surface-variant">
                  Lines {activeCitation.lineRange}
                </p>
              )}
            </div>

            <div className="p-4 rounded-md bg-background border border-outline-variant font-mono text-mono-sm text-on-surface-variant overflow-x-auto">
              <pre className="whitespace-pre-wrap">{activeCitation.snippet}</pre>
            </div>

            <Link
              href={
                activeCitation.kind === "commit"
                  ? `/explorer?id=${encodeURIComponent(repoId)}`
                  : `/modules?id=${encodeURIComponent(repoId)}`
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-lg hover:border-electric-violet transition-colors duration-state-change"
            >
              <span>
                {activeCitation.kind === "commit"
                  ? "Open in Commit Graph"
                  : "Open in Module Map"}
              </span>
            </Link>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-center font-body text-body-sm text-on-surface-variant">
            Click any commit or file citation to inspect its evidence.
          </div>
        )}
      </aside>
    </div>
  );
}
