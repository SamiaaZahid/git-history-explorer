import type { ReactNode } from "react";

interface GlassPanelProps {
  /** Content rendered inside the glass panel. */
  children: ReactNode;
  /** Optional additional Tailwind utility classes. */
  className?: string;
  /** Visual emphasis variant. */
  variant?: "default" | "elevated" | "highlighted";
  /** Enables snappy pop-up hover reaction for interactive tiles. */
  interactive?: boolean;
}

/**
 * Sleek dark translucent surface with soft edge sheen and optional pop-up hover.
 */
export function GlassPanel({
  children,
  className = "",
  variant = "default",
  interactive = false,
}: GlassPanelProps) {
  const variantClasses = {
    default: "bg-white/[0.035] border-white/[0.06]",
    elevated: "bg-white/[0.05] border-white/[0.08]",
    highlighted: "bg-primary-container/40 border-electric-violet/45",
  }[variant];

  const interactiveClasses = interactive
    ? "tile-interactive hover:bg-white/[0.06] hover:border-white/[0.14]"
    : "";

  return (
    <div
      className={`backdrop-blur-md border rounded-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] ${variantClasses} ${interactiveClasses} ${className}`}
    >
      {children}
    </div>
  );
}
