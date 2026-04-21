export type ConfidenceLevel = "high" | "medium" | "low";

export function scoreConfidence(scores: number[]): ConfidenceLevel {
  if (scores.length === 0) return "low";
  const maxScore = Math.max(...scores);
  if (maxScore >= 2.5) return "high";
  if (maxScore >= 1.5) return "medium";
  return "low";
}
