import type { ReactNode } from "react";

interface GlassPanelProps {
  /** Content rendered inside the glass panel. */
  children: ReactNode;
  /** Optional additional Tailwind utility classes. */
  className?: string;
  /** Visual emphasis variant. */
  variant?: "default" | "elevated" | "highlighted";
}

/**
 * Reusable translucent glass surface matching the Stitch design tokens.
 */
export function GlassPanel({
  children,
  className = "",
  variant = "default",
}: GlassPanelProps) {
  const variantClasses = {
    default: "bg-surface-container-low/80 border-outline-variant",
    elevated: "bg-surface-container/80 border-outline-variant",
    highlighted: "bg-surface-container-high/90 border-electric-violet",
  }[variant];

  return (
    <div
      className={`backdrop-blur-md border rounded-lg ${variantClasses} ${className}`}
    >
      {children}
    </div>
  );
}
