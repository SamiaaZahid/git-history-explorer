import { Suspense } from "react";
import { InsightsView } from "@/components/InsightsView";

/**
 * Repository Insights bento analytics route (/insights).
 */
export default function InsightsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
          Loading insights...
        </div>
      }
    >
      <InsightsView />
    </Suspense>
  );
}
