/**
 * Runs tests/replies.eval.json against the classifier and prints every result.
 *   npx tsx scripts/run-eval.ts            → rule-based fallback
 *   GEMINI_API_KEY=... npx tsx scripts/run-eval.ts --llm   → Gemini (with fallback and guards)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { GeminiClassifier, RuleClassifier } from "../src/lib/classify";
import { runEval, type EvalCase } from "../src/lib/classify/eval";

async function main() {
  const cases = JSON.parse(readFileSync(path.join(import.meta.dirname, "../tests/replies.eval.json"), "utf8")) as EvalCase[];
  const useLlm = process.argv.includes("--llm");
  if (useLlm && !process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY not set");
  const classifier = useLlm ? new GeminiClassifier(process.env.GEMINI_API_KEY!, process.env.GEMINI_MODEL || "gemini-3.5-flash") : new RuleClassifier();
  const { results, accuracy, falseYes } = await runEval(cases, classifier);
  for (const r of results) {
    const got = `${r.got.intent}${r.got.plus_ones !== null ? ` +${r.got.plus_ones}` : ""}${r.got.dietary.length ? ` [${r.got.dietary.map((d) => `${d.category}:${d.count}`).join(", ")}]` : ""}${r.got.opt_out ? " opt-out" : ""} (${r.got.source})`;
    console.log(`${r.pass ? "PASS" : "FAIL"} #${String(r.id).padStart(2)} ${r.input.replace(/\n/g, " ").slice(0, 70).padEnd(70)} → ${got}${r.problems.length ? `   ✗ ${r.problems.join("; ")}` : ""}`);
  }
  console.log(`\n${useLlm ? "Gemini" : "Rules"}: ${results.filter((r) => r.pass).length}/${results.length} = ${(accuracy * 100).toFixed(1)}%   false yes: ${falseYes}`);
  if (falseYes > 0 || accuracy < 0.9) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
