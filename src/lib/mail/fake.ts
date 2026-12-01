import type { InboundMail, Inbox, Mailer, OutboundMail } from "./types";

/** Records every email instead of sending it. Can be told to fail for some addresses. */
export class FakeMailer implements Mailer {
  sent: (OutboundMail & { at: Date })[] = [];
  failFor = new Set<string>();
  failTimes = new Map<string, number>();
  constructor(private now: () => Date = () => new Date()) {}
  async send(m: OutboundMail) {
    const left = this.failTimes.get(m.to) ?? 0;
    if (left > 0) {
      this.failTimes.set(m.to, left - 1);
      throw new Error("temporary SMTP failure");
    }
    if (this.failFor.has(m.to)) throw new Error("550 mailbox unavailable");
    this.sent.push({ ...m, at: this.now() });
    return { messageId: m.messageId };
  }
  to(addr: string) {
    return this.sent.filter((s) => s.to === addr);
  }
}

/** A mailbox the simulation drops guest replies into. */
export class FakeInbox implements Inbox {
  mails: InboundMail[] = [];
  private n = 0;
  constructor(private now: () => Date = () => new Date()) {}

  push(m: Partial<InboundMail> & { from: string; text: string }) {
    this.n++;
    const full: InboundMail = {
      messageId: m.messageId ?? `<reply-${this.n}@guest.test>`,
      from: m.from.toLowerCase(),
      fromName: m.fromName ?? "",
      subject: m.subject ?? "Re: invitation",
      text: m.text,
      date: m.date ?? this.now(),
      inReplyTo: m.inReplyTo ?? null,
      references: m.references ?? [],
      isOwn: m.isOwn ?? false,
      isBounce: m.isBounce ?? false,
      bounceRecipients: m.bounceRecipients ?? [],
    };
    this.mails.push(full);
    return full;
  }

  async fetchNew(since: Date, alreadySeen: (ids: string[]) => Promise<Set<string>>, max: number) {
    const cand = this.mails.filter((m) => m.date.getTime() >= since.getTime());
    const seen = await alreadySeen(cand.map((m) => m.messageId));
    return cand.filter((m) => !seen.has(m.messageId)).slice(0, max);
  }
  async close() {}
}
