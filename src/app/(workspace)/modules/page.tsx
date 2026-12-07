import { Suspense } from "react";
import { ModuleMapView } from "@/components/ModuleMapView";

/**
 * Module Dependency Map route (/modules).
 */
export default function ModulesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
          Loading module map...
        </div>
      }
    >
      <ModuleMapView />
    </Suspense>
  );
}
