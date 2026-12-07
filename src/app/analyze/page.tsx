import { Suspense } from "react";
import { AnalyzeView } from "@/components/AnalyzeView";

/**
 * Loading and repository analysis progress route (/analyze).
 */
export default function AnalyzePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background text-on-surface flex items-center justify-center font-mono text-mono-sm">
          Preparing analysis view...
        </div>
      }
    >
      <AnalyzeView />
    </Suspense>
  );
}
