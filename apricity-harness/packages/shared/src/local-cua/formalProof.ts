export interface Candidate {
  id: string;
  [key: string]: unknown;
}

export interface ProductContext {
  runPhase: "idle" | "running" | "completed" | "compacting" | "goalVerifying";
  queue: "empty" | "text" | "goal" | "compact" | "mixed";
  compactMemory: "never" | "compactable" | "justCompacted" | "notNeeded";
  canCompactAgain: boolean;
  goal: "none" | "active" | "verifying" | "verified" | "failed";
  selectedTurn: "latest" | "old" | "none";
  forked: boolean;
}

export const userCandidates: Candidate[] = [];

export function evaluate(
  _context: ProductContext,
  _candidate: Candidate,
): { kind: "allow" | "enqueue" | "choice" | "reject" | "undefined"; ruleId: string } {
  return { kind: "undefined", ruleId: "localStub" };
}
