import { LandingView } from "@/components/LandingView";
import type { SampleRepo } from "@/lib/types";

const SAMPLE_REPOS: SampleRepo[] = [
  {
    fullName: "vercel/next.js",
    url: "https://github.com/vercel/next.js",
    description: "The React Framework for the Web",
    language: "TypeScript",
  },
  {
    fullName: "pallets/flask",
    url: "https://github.com/pallets/flask",
    description: "Lightweight WSGI web application framework in Python",
    language: "Python",
  },
  {
    fullName: "colinhacks/zod",
    url: "https://github.com/colinhacks/zod",
    description: "TypeScript-first schema validation with static type inference",
    language: "TypeScript",
  },
];

/**
 * Landing page route (/).
 */
export default function HomePage() {
  return <LandingView sampleRepos={SAMPLE_REPOS} />;
}
