import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import { DESK_HEADER, normalizeMessageId, parseReferences, type InboundMail, type Inbox, type Mailer, type OutboundMail } from "./types";

export class GmailMailer implements Mailer {
  private transport: ReturnType<typeof nodemailer.createTransport>;
  constructor(private user: string, pass: string, private fromName = "Basil & Brass RSVP Desk") {
    this.transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      pool: true,
      maxConnections: 3,
      maxMessages: 100,
      auth: { user, pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }

  async send(m: OutboundMail) {
    const info = await this.transport.sendMail({
      from: { name: m.fromName ?? this.fromName, address: this.user },
      to: m.to,
      subject: m.subject,
      text: m.text,
      html: m.html,
      messageId: m.messageId,
      inReplyTo: m.inReplyTo ?? undefined,
      references: m.references && m.references.length ? m.references.join(" ") : undefined,
      headers: m.asGuest ? {} : { [DESK_HEADER]: "1" },
    });
    return { messageId: normalizeMessageId(info.messageId) ?? m.messageId };
  }

  async close() {
    this.transport.close();
  }
}

function firstAddress(a: AddressObject | AddressObject[] | undefined): { address: string; name: string } {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value?.[0];
  return { address: (v?.address ?? "").toLowerCase(), name: v?.name ?? "" };
}

const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export class GmailInbox implements Inbox {
  private client: ImapFlow | null = null;
  constructor(private user: string, private pass: string) {}

  private async connect() {
    if (this.client) return this.client;
    const c = new ImapFlow({
      host: "imap.gmail.com",
      port: 993,
      secure: true,
      auth: { user: this.user, pass: this.pass },
      logger: false,
      socketTimeout: 30000,
    });
    c.on("error", () => {});
    await c.connect();
    this.client = c;
    return c;
  }

  async fetchNew(since: Date, alreadySeen: (ids: string[]) => Promise<Set<string>>, max: number): Promise<InboundMail[]> {
    const client = await this.connect();
    const lock = await client.getMailboxLock("INBOX");
    const out: InboundMail[] = [];
    try {
      // IMAP SINCE has day granularity; filter precisely on internalDate below.
      const sinceDay = new Date(since.getTime() - 24 * 3600 * 1000);
      const uids = (await client.search({ since: sinceDay }, { uid: true })) || [];
      if (uids.length === 0) return out;
      // Replies are always among the newest messages; reading only their headers keeps each tick fast.
      const recent = uids.slice(-400);
      const heads: { uid: number; id: string; date: Date }[] = [];
      for await (const msg of client.fetch(recent, { uid: true, envelope: true, internalDate: true }, { uid: true })) {
        const date = msg.internalDate ? new Date(msg.internalDate) : new Date(0);
        if (date.getTime() < since.getTime()) continue;
        const id = normalizeMessageId(msg.envelope?.messageId) ?? `<uid-${msg.uid}-${date.getTime()}@imap.local>`;
        heads.push({ uid: msg.uid, id, date });
      }
      if (heads.length === 0) return out;
      const seen = await alreadySeen(heads.map((h) => h.id));
      const todo = heads.filter((h) => !seen.has(h.id)).sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, max);
      for (const h of todo) {
        const one = await client.fetchOne(String(h.uid), { source: true, uid: true }, { uid: true });
        if (!one || !one.source) continue;
        const parsed = await simpleParser(one.source, { skipHtmlToText: false, skipImageLinks: true, skipTextToHtml: true });
        const from = firstAddress(parsed.from);
        const ct = String(parsed.headers.get("content-type") && (parsed.headers.get("content-type") as any).value ? (parsed.headers.get("content-type") as any).value : "") +
          " " + JSON.stringify((parsed.headers.get("content-type") as any)?.params ?? {});
        const isBounce =
          /mailer-daemon|postmaster/i.test(from.address) ||
          (/multipart\/report/i.test(ct) && /delivery-status/i.test(ct)) ||
          /^(delivery status notification|undeliverable|mail delivery (failed|subsystem)|returned mail)/i.test(parsed.subject ?? "");
        const raw = one.source.toString("utf8");
        let bounceRecipients: string[] = [];
        if (isBounce) {
          const failed = parsed.headers.get("x-failed-recipients");
          const fromHeader = failed ? String(failed).match(EMAIL_IN_TEXT) ?? [] : [];
          const finalRcpt = [...raw.matchAll(/(?:Final|Original)-Recipient:\s*rfc822;\s*([^\s;]+)/gi)].map((m) => m[1]);
          bounceRecipients = [...new Set([...fromHeader, ...finalRcpt].map((s) => s.toLowerCase()))];
          if (bounceRecipients.length === 0) bounceRecipients = [...new Set((parsed.text ?? "").match(EMAIL_IN_TEXT) ?? [])].map((s) => s.toLowerCase());
        }
        out.push({
          messageId: h.id,
          from: from.address,
          fromName: from.name,
          subject: parsed.subject ?? "",
          text: parsed.text ?? (typeof parsed.html === "string" ? parsed.html.replace(/<[^>]+>/g, " ") : ""),
          date: h.date,
          inReplyTo: normalizeMessageId(parsed.inReplyTo),
          references: parseReferences(parsed.references as any),
          isOwn: Boolean(parsed.headers.get(DESK_HEADER.toLowerCase())),
          isBounce,
          bounceRecipients,
          uid: h.uid,
        });
      }
    } finally {
      lock.release();
    }
    return out;
  }

  async markSeen(uids: number[]) {
    if (!this.client || uids.length === 0) return;
    const lock = await this.client.getMailboxLock("INBOX");
    try {
      await this.client.messageFlagsAdd(uids.map(String).join(","), ["\\Seen"], { uid: true });
    } catch {
      // non-critical
    } finally {
      lock.release();
    }
  }

  async close() {
    if (this.client) {
      try {
        await this.client.logout();
      } catch {
        // ignore
      }
      this.client = null;
    }
  }
}
