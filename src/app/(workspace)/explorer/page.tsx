import { Suspense } from "react";
import { ExplorerView } from "@/components/ExplorerView";

/**
 * Commit Graph Explorer route (/explorer).
 */
export default function ExplorerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
          Loading commit explorer...
        </div>
      }
    >
      <ExplorerView />
    </Suspense>
  );
}
