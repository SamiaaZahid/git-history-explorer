import { Suspense } from "react";
import { OverviewView } from "@/components/OverviewView";

/**
 * Beginner-friendly "Start here" Overview route (/overview).
 */
export default function OverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
          Loading repository overview...
        </div>
      }
    >
      <OverviewView />
    </Suspense>
  );
}
