import { ExplorerView } from "@/components/ExplorerView";
import { mockBranches, mockCommits } from "@/lib/mock";

/**
 * Commit Graph Explorer route (/explorer).
 */
export default function ExplorerPage() {
  return <ExplorerView commits={mockCommits} branches={mockBranches} />;
}
