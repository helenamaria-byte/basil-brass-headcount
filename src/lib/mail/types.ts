export const DESK_HEADER = "X-Basil-Brass-Desk";

export interface OutboundMail {
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId: string; // we set our own Message-ID so replies can be routed back
  inReplyTo?: string | null;
  references?: string[];
  /** Sample event only: a stand-in guest reply. Omits the desk header so the inbox reads it like any guest email. */
  asGuest?: boolean;
  fromName?: string;
}

export interface Mailer {
  send(m: OutboundMail): Promise<{ messageId: string }>;
  close?(): Promise<void>;
}

export interface InboundMail {
  messageId: string;
  from: string; // lowercased address
  fromName: string;
  subject: string;
  text: string;
  date: Date; // when the mailbox received it
  inReplyTo: string | null;
  references: string[];
  /** Sent by this desk (has our header). Never processed as a reply. */
  isOwn: boolean;
  isBounce: boolean;
  /** Addresses a bounce says could not be delivered. */
  bounceRecipients: string[];
  uid?: number;
}

export interface Inbox {
  /** New messages received at or after `since`, skipping Message-IDs already processed. */
  fetchNew(since: Date, alreadySeen: (ids: string[]) => Promise<Set<string>>, max: number): Promise<InboundMail[]>;
  markSeen?(uids: number[]): Promise<void>;
  close(): Promise<void>;
}

export function normalizeMessageId(id: string | null | undefined): string | null {
  if (!id) return null;
  const s = String(id).trim();
  if (!s) return null;
  return s.startsWith("<") ? s : `<${s}>`;
}

export function parseReferences(v: string | string[] | null | undefined): string[] {
  if (!v) return [];
  const s = Array.isArray(v) ? v.join(" ") : v;
  return (s.match(/<[^>\s]+>/g) ?? []).slice(-30);
}
