/*
 * REPORT · what the client receives.
 * This module turns the analysis findings into a readable Markdown report.
 * The format is:
 *   1. A short verdict (e.g., "Profit" or "Loss")
 *   2. Key numbers (30‑day, 90‑day, total PnL, unrealized PnL)
 *   3. Evidence links or references that support each number.
 */
export type Findings = {
  /** Short verdict, e.g. "Profit", "Loss", "Break‑even" */
  verdict: string;
  /** Human‑readable lines that contain the numeric results */
  numbers: string[];
  /** URLs or textual references that back up the numbers. The array length should match numbers length; if shorter, remaining numbers will have no explicit evidence. */
  evidence: string[];
  /** Optional raw data for debugging or further processing */
  data?: unknown;
};

/**
 * Render a Findings object as Markdown.
 * The output starts with a level‑2 heading containing the verdict,
 * followed by a blank line, then a bullet list of the numbers.
 * If an evidence entry exists for a number, it is shown in parentheses after the number.
 * After the numbers, a separate "Evidence" section lists any remaining evidence items.
 */
export function render(f: Findings): string {
  const lines: string[] = [];
  // Verdict as the main title
  lines.push(`## ${f.verdict}`);
  lines.push("");

  // Numbers with inline evidence when available
  if (f.numbers && f.numbers.length) {
    f.numbers.forEach((num, idx) => {
      const ev = f.evidence && f.evidence[idx] ? ` (${f.evidence[idx]})` : "";
      lines.push(`- ${num}${ev}`);
    });
    lines.push("");
  }

  // Additional evidence that was not paired with a number
  const extraEvidence = f.evidence.slice(f.numbers.length);
  if (extraEvidence && extraEvidence.length) {
    lines.push("**Evidence:**");
    lines.push(...extraEvidence.map(e => `- ${e}`));
  }

  return lines.join("\n");
}
