import { ModuleMapView } from "@/components/ModuleMapView";
import { mockDependencies, mockModules } from "@/lib/mock";

/**
 * Module Dependency Map route (/modules).
 */
export default function ModulesPage() {
  return (
    <ModuleMapView modules={mockModules} dependencies={mockDependencies} />
  );
}
