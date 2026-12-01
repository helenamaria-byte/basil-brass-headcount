/**
 * Strips the quoted earlier email, signatures and reply boilerplate so the classifier only sees
 * what the guest actually wrote. Otherwise our own questions ("bringing anyone? dietary?") leak in.
 */
export function cleanReply(raw: string | null | undefined): string {
  if (!raw) return "";
  let t = String(raw).replace(/\r\n?/g, "\n");

  const cutAt = (re: RegExp) => {
    const m = re.exec(t);
    if (m && m.index >= 0) t = t.slice(0, m.index);
  };
  // "On Tue, 1 Dec 2026 at 18:00, Basil & Brass <desk@x.com> wrote:" (can wrap across two lines)
  cutAt(/(^|\n)[ \t]*On\b[^\n]{0,300}(\n[^\n]{0,200})?\bwrote:/i);
  // Hindi Gmail: "... ने लिखा:"
  cutAt(/(^|\n)[^\n]{0,300}ने लिखा:/);
  // Outlook style headers
  cutAt(/(^|\n)[ \t]*-{2,}\s*Original Message\s*-{2,}/i);
  cutAt(/(^|\n)[ \t]*_{8,}/);
  cutAt(/(^|\n)[ \t]*From:\s[^\n]+\n[ \t]*(Sent|Date):\s/i);
  cutAt(/(^|\n)[ \t]*-{5,}\s*Forwarded message/i);
  // Signatures
  cutAt(/(^|\n)--\s*\n/);
  cutAt(/(^|\n)[ \t]*(Sent from my (iPhone|iPad|Android|phone|mobile|Galaxy)|Get Outlook for|Sent via|Sent from Mail for Windows)[^\n]*/i);

  t = t
    .split("\n")
    .filter((l) => !/^\s*>/.test(l))
    .join("\n");
  t = t.replace(/[ ​﻿]/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return t.slice(0, 2000);
}
