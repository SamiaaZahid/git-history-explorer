import { LandingView } from "@/components/LandingView";
import { mockSampleRepos } from "@/lib/mock";

/**
 * Landing page (/) displaying the repository URL input and sample repos.
 */
export default function HomePage() {
  return <LandingView sampleRepos={mockSampleRepos} />;
}
