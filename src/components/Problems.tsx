import type { ValidationIssue } from "@/lib/types";
import { where, whyItMatters } from "./why";

export function Problems({ errors, warnings }: { errors: ValidationIssue[]; warnings?: string[] }) {
  return (
    <>
      <ul className="problems">
        {errors.map((e, i) => (
          <li key={i} className="problem">
            <div className="where">{where(e)}</div>
            <div style={{ fontWeight: 600, margin: "4px 0" }}>{e.message}</div>
            <div className="small sub">
              <b style={{ color: "var(--ink-2)" }}>Why it matters:</b> {whyItMatters(e)}
            </div>
            {e.fix ? (
              <div className="small" style={{ marginTop: 4 }}>
                <b className="green">How to fix:</b> {e.fix}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {warnings && warnings.length ? (
        <ul className="check" style={{ marginTop: 16 }}>
          {warnings.map((w, i) => (
            <li key={i} className="warn small">
              {w}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
