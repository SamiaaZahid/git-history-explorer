import { Suspense } from "react";
import { AskView } from "@/components/AskView";

/**
 * Ask the Repo AI Q&A route (/ask).
 */
export default function AskPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
          Loading Q&amp;A view...
        </div>
      }
    >
      <AskView />
    </Suspense>
  );
}
