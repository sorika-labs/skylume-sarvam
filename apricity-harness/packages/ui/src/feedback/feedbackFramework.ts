import {
  DEFAULT_FEEDBACK_TICKET_FRAMEWORK,
  type ApricityProvider,
  type FeedbackTicketFramework,
} from "@apricity/shared";

export function inferFeedbackFrameworkFromAgentProvider(
  _provider: ApricityProvider | null | undefined,
): FeedbackTicketFramework {
  return DEFAULT_FEEDBACK_TICKET_FRAMEWORK;
}
