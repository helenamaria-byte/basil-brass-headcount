import { describe, expect, it } from "vitest";
import cases from "./replies.eval.json";
import { runEval, type EvalCase } from "../src/lib/classify/eval";
import { GeminiClassifier, RuleClassifier, cleanReply } from "../src/lib/classify";

describe("reply eval (rule-based fallback, runs in CI without an API key)", () => {
  it("has at least 40 cases", () => expect(cases.length).toBeGreaterThanOrEqual(40));
  it("0 false yes on no / maybe / opt-out / unclear, and ≥ 90% overall", async () => {
    const { results, accuracy, falseYes } = await runEval(cases as EvalCase[], new RuleClassifier());
    const failed = results.filter((r) => !r.pass).map((r) => `#${r.id} "${r.input}": ${r.problems.join("; ")}`);
    expect(falseYes, failed.join("\n")).toBe(0);
    expect(accuracy, failed.join("\n")).toBeGreaterThanOrEqual(0.9);
  });
});

describe.runIf(Boolean(process.env.GEMINI_API_KEY) && process.env.RUN_LLM_EVAL === "1")("reply eval (Gemini)", () => {
  it("0 false yes and ≥ 90% overall", async () => {
    const c = new GeminiClassifier(process.env.GEMINI_API_KEY!, process.env.GEMINI_MODEL || "gemini-3.5-flash");
    const { results, accuracy, falseYes } = await runEval(cases as EvalCase[], c);
    const failed = results.filter((r) => !r.pass).map((r) => `#${r.id} "${r.input}": ${r.problems.join("; ")} (${r.got.source})`);
    expect(falseYes, failed.join("\n")).toBe(0);
    expect(accuracy, failed.join("\n")).toBeGreaterThanOrEqual(0.9);
  }, 300000);
});

describe("cleanReply", () => {
  it("strips quoted text, On…wrote blocks and signatures", () => {
    const raw = "Yes, coming with my wife\n\nSent from my iPhone\n\nOn Tue, 1 Dec 2026 at 6:00 pm, Desk <d@x.com> wrote:\n> Are you bringing anyone?\n> Any dietary requirements?";
    expect(cleanReply(raw)).toBe("Yes, coming with my wife");
  });
  it("handles Outlook-style headers", () => {
    expect(cleanReply("No thanks\n\nFrom: Desk <d@x.com>\nSent: Tuesday\nSubject: invite\nAre you coming?")).toBe("No thanks");
  });
});
