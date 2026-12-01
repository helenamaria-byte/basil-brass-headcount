import type { Classifier } from "./index";
import type { Classification } from "../types";

export interface EvalCase {
  id: number;
  text?: string;
  subject?: string;
  sequence?: string[];
  expect: { intent: string; opt_out?: boolean; plus_ones?: number; dietary?: Record<string, number>; auto_reply?: boolean };
}

export interface EvalResult {
  id: number;
  input: string;
  pass: boolean;
  falseYes: boolean;
  got: Pick<Classification, "intent" | "opt_out" | "plus_ones" | "dietary" | "source"> & { reason?: string };
  problems: string[];
}

/** Latest clear answer wins across a sequence: a yes/no replaces earlier answers; a later maybe/unclear keeps the last clear one. */
function fold(cs: Classification[]): Classification {
  let clear: Classification | null = null;
  for (const c of cs) if (c.intent === "yes" || c.intent === "no") clear = c;
  return clear ?? cs[cs.length - 1];
}

export async function runEval(cases: EvalCase[], classifier: Classifier): Promise<{ results: EvalResult[]; accuracy: number; falseYes: number }> {
  const results: EvalResult[] = [];
  for (const c of cases) {
    const inputs = c.sequence ?? [c.text ?? ""];
    const cs: Classification[] = [];
    for (const t of inputs) cs.push(await classifier.classify(t, c.subject ?? ""));
    const got = fold(cs);
    const problems: string[] = [];
    if (got.intent !== c.expect.intent) problems.push(`intent ${got.intent} ≠ ${c.expect.intent}`);
    if (c.expect.opt_out !== undefined && Boolean(cs.some((x) => x.opt_out)) !== c.expect.opt_out) problems.push(`opt_out ≠ ${c.expect.opt_out}`);
    if (c.expect.plus_ones !== undefined && got.plus_ones !== c.expect.plus_ones) problems.push(`plus_ones ${got.plus_ones} ≠ ${c.expect.plus_ones}`);
    if (c.expect.dietary !== undefined) {
      const gd = Object.fromEntries(got.dietary.map((d) => [d.category, d.count]));
      const want = c.expect.dietary;
      const keys = new Set([...Object.keys(gd), ...Object.keys(want)]);
      for (const k of keys) if ((gd[k] ?? 0) !== (want[k] ?? 0)) problems.push(`dietary ${k} ${gd[k] ?? 0} ≠ ${want[k] ?? 0}`);
    }
    const falseYes = got.intent === "yes" && c.expect.intent !== "yes";
    results.push({
      id: c.id,
      input: inputs.join(" ⟶ "),
      pass: problems.length === 0,
      falseYes,
      got: { intent: got.intent, opt_out: got.opt_out, plus_ones: got.plus_ones, dietary: got.dietary, source: got.source, reason: got.reason },
      problems,
    });
  }
  const passed = results.filter((r) => r.pass).length;
  return { results, accuracy: passed / results.length, falseYes: results.filter((r) => r.falseYes).length };
}
