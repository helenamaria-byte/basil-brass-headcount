/**
 * Every rule default lives here, so one line changes it if the instructor clarifies otherwise.
 * See README "Rules and decisions" for what each one means.
 */
export const config = {
  /** Status for a guest who was asked to clarify and is still unclear. Brief: "counted as not attending". */
  UNCLEAR_AFTER_CLARIFY_STATUS: "DECLINED" as "DECLINED" | "NO_REPLY",

  /** Reminders: at most this many, at start + k * gap, only before the window closes. */
  MAX_REMINDERS: 2,

  /** Most replies (ack/clarify/notes) the desk sends one guest per event: stops loops with auto-responders. */
  MAX_DESK_REPLIES_PER_GUEST: 6,

  /** Minimum minutes between reminder 1 and reminder 2 if a late tick finds both due. */
  MIN_MINUTES_BETWEEN_REMINDERS: 1,

  /** Plus-ones above this are treated as an unclear reply. */
  MAX_PLUS_ONES: 10,

  /** Classifier confidence below this is treated as unclear. */
  MIN_CONFIDENCE: 0.6,

  /** Gemini call timeout before the rule-based fallback takes over. */
  LLM_TIMEOUT_MS: 8000,

  /** Upload limits. */
  MAX_FILE_BYTES: 5 * 1024 * 1024,
  MAX_GUESTS: 1000,

  /** Warn (not reject) when the window is longer than the owner's 2-hour expectation. */
  WINDOW_WARN_MINUTES: 120,

  /**
   * Once a guest declines, the desk never emails them again, even if they later write "actually yes".
   * The later yes still counts in the headcount (latest clear answer wins), but no ack/confirm is sent.
   */
  EMAIL_AFTER_DECLINE_CHANGE: false,

  /**
   * Reserved test domains (RFC 2606/6761: example.com/.net/.org, *.test, *.invalid, *.localhost, *.example)
   * can never receive mail. The desk records them but does not send, to protect the mailbox's reputation.
   */
  SKIP_RESERVED_DOMAINS: true,

  /** Tick budget: stop starting new work after this many ms (Vercel limit is 60s). */
  TICK_BUDGET_MS: 45000,

  /** Most outbound emails started in one tick; the rest continue next tick. */
  MAX_SENDS_PER_TICK: 60,

  /** Parallel SMTP sends. */
  SEND_CONCURRENCY: 3,

  /** Attempts per email (first try + retries with backoff). */
  SEND_ATTEMPTS: 3,

  /** Lock lease for a tick. */
  TICK_LOCK_SECONDS: 55,

  /** Lazy ticks (triggered by page views) are skipped if a tick ran this recently. */
  LAZY_TICK_MIN_INTERVAL_SECONDS: 15,

  /** Display timezone. Everything is stored in UTC. */
  TIMEZONE: "Asia/Kolkata",

  /** Dietary categories the report normalises to. */
  DIETARY_CATEGORIES: [
    "Vegetarian",
    "Vegan",
    "Jain",
    "Gluten-free",
    "Nut allergy",
    "Dairy-free",
    "Halal",
    "Other",
  ] as const,
};

export type DietaryCategory = (typeof config.DIETARY_CATEGORIES)[number];
