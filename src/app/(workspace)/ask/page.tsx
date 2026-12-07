import { AskView } from "@/components/AskView";
import {
  mockChatMessages,
  mockRepoSummary,
  mockSuggestedQuestions,
} from "@/lib/mock";

/**
 * Ask the Repo AI Q&A route (/ask).
 */
export default function AskPage() {
  return (
    <AskView
      repo={mockRepoSummary}
      initialMessages={mockChatMessages}
      suggestedQuestions={mockSuggestedQuestions}
    />
  );
}
