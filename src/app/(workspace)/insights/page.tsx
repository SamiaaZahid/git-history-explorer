import { InsightsView } from "@/components/InsightsView";
import {
  mockCommitActivity,
  mockContributors,
  mockHotspots,
  mockLanguages,
  mockRepoSummary,
} from "@/lib/mock";

/**
 * Repository Insights bento analytics route (/insights).
 */
export default function InsightsPage() {
  return (
    <InsightsView
      repo={mockRepoSummary}
      hotspots={mockHotspots}
      contributors={mockContributors}
      commitActivity={mockCommitActivity}
      languages={mockLanguages}
    />
  );
}
