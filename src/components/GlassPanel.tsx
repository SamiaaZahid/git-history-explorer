import type { ReactNode } from "react";

interface GlassPanelProps {
  /** Content rendered inside the glass panel. */
  children: ReactNode;
  /** Optional additional Tailwind utility classes. */
  className?: string;
  /** Visual emphasis variant. */
  variant?: "default" | "elevated" | "highlighted";
  /** Enables smooth lift hover reaction for interactive tiles. */
  interactive?: boolean;
}

/**
 * Sleek dark translucent surface with soft top sheen, subtle border,
 * and optional hover lift.
 */
export function GlassPanel({
  children,
  className = "",
  variant = "default",
  interactive = false,
}: GlassPanelProps) {
  const variantClasses = {
    default: "bg-white/[0.035] border-white/[0.07]",
    elevated: "bg-white/[0.05] border-white/[0.09]",
    highlighted: "bg-primary-container/35 border-electric-violet/40",
  }[variant];

  const interactiveClasses = interactive
    ? "tile-interactive hover:bg-white/[0.06] hover:border-white/[0.15]"
    : "";

  return (
    <div
      className={`backdrop-blur-md border rounded-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.07)] ${variantClasses} ${interactiveClasses} ${className}`}
    >
      {children}
    </div>
  );
}
