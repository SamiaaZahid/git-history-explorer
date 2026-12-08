import type { ReactNode } from "react";

interface GlassPanelProps {
  /** Content rendered inside the glass panel. */
  children: ReactNode;
  /** Optional additional Tailwind utility classes. */
  className?: string;
  /** Visual emphasis variant. */
  variant?: "default" | "elevated" | "highlighted";
  /** Enables smooth lift hover reaction with subtle bottom glow. */
  interactive?: boolean;
}

/**
 * Balanced dark translucent surface with soft edge sheen, subtle border,
 * and optional hover lift with bottom glow.
 */
export function GlassPanel({
  children,
  className = "",
  variant = "default",
  interactive = false,
}: GlassPanelProps) {
  const variantClasses = {
    default: "bg-[#111322]/55 border-white/[0.08]",
    elevated: "bg-[#141729]/65 border-white/[0.11]",
    highlighted: "bg-primary-container/35 border-electric-violet/40",
  }[variant];

  const interactiveClasses = interactive
    ? "tile-interactive hover:bg-[#16192C]/70 hover:border-white/[0.16]"
    : "";

  return (
    <div
      className={`backdrop-blur-md border rounded-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] ${variantClasses} ${interactiveClasses} ${className}`}
    >
      {children}
    </div>
  );
}
