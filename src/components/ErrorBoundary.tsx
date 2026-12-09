"use client";

import React, { Component, type ErrorInfo, type ReactNode } from "react";
import Link from "next/link";
import { GlassPanel } from "@/components/GlassPanel";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Reusable React error boundary for workspace views.
 * Catches unexpected rendering errors and offers recovery actions.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(_error: Error, _errorInfo: ErrorInfo): void {
    // Handled via fallback UI state.
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: "" });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <GlassPanel className="w-full max-w-lg p-6 border-error/50 flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <span
              className="material-symbols-outlined text-headline-md text-error shrink-0"
              aria-hidden="true"
            >
              error
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <h2 className="font-title text-title-lg text-on-surface">
                {this.props.fallbackTitle ?? "Something went wrong"}
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant break-words">
                {this.state.message}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3">
            <Link
              href="/"
              className="px-3.5 py-2 rounded-md bg-surface-container border border-outline-variant font-label text-label-md text-on-surface hover:border-electric-violet transition-colors"
            >
              Go Home
            </Link>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-3.5 py-2 rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-electric-violet transition-colors"
            >
              Try Again
            </button>
          </div>
        </GlassPanel>
      </div>
    );
  }
}
