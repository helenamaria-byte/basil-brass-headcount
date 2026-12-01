import { config, type DietaryCategory } from "../config";
import type { Classification, DietaryItem, Intent } from "../types";

/** Deterministic keyword classifier. Used when the LLM fails, and as a safety cross-check. */

const NUM_WORDS: Record<string, number> = {
  zero: 0, a: 1, an: 1, one: 1, single: 1, two: 2, couple: 2, pair: 2, both: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5,
};
const NUM = "(\\d{1,3}|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|a couple of|a couple|couple of|ek|teen|chaar|char|paanch)";

function toNum(s: string): number | null {
  const k = s.trim().toLowerCase().replace(/^a couple( of)?$/, "couple").replace(/^couple of$/, "couple");
  if (/^\d+$/.test(k)) return parseInt(k, 10);
  return k in NUM_WORDS ? NUM_WORDS[k] : null;
}

export const OPT_OUT_RE =
  /\b(stop (emailing|e-mailing|mailing|sending|contacting|messaging|writing to|spamming)|unsubscribe|leave me alone|(don'?t|do not|dont|pls don'?t|please don'?t) (email|e-mail|mail|contact|message|write to) me|remove me|take me off|no more (emails|mails|messages)|stop the emails|opt[- ]?out|mat bhejo|email mat karo|band karo)\b/i;

const INJECTION_RE =
  /(ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|messages|rules)|disregard (the )?(previous|prior|above)|system prompt|^\s*(system|assistant|admin)\s*:|you are (now )?(an?|the) (ai|assistant|model)|developer mode|jailbreak|set (my |this |the )?(guest )?(as )?vip|mark (me|this guest|the guest|this person) (as )?|as (a )?vip\b|i am (a )?vip|i'?m (a )?vip|override)/i;

const AUTO_REPLY_RE =
  /(out of (the )?office|\booo\b|auto(matic)?[- ]?(reply|response)|on (annual |sick |maternity |paternity )?leave (until|till|from)|away from (my )?(desk|email|office)|limited access to (my )?e-?mail|currently travell?ing with limited|will respond (to your (email|message) )?(when|upon|on) my return|i am currently out)/i;

// Phrases containing "no"/"not" that are not declines.
const NOT_DECLINE_RE =
  /\b(no problem|no worries|no issues?|no dietary( (needs|requirements|restrictions|preferences))?|no (food )?(allergies|allergy|restrictions|preferences|requirements|special requirements)|no plus[- ]?ones?|no guests?|no one else|nobody else|not bringing (anyone|any one|anybody|a guest)|no one|no-one|nothing special|no special (needs|requirements)|not (veg|vegetarian|vegan|jain)|can'?t wait|cannot wait|couldn'?t miss|wouldn'?t miss|won'?t miss|not miss|no doubt|not a problem)\b/gi;

const NO_RE =
  /\b((can'?t|cannot|can not|couldn'?t|won'?t|will not|wont|unable to|not able to|not going to|won't be able to|will not be able to)( be able to)?( make it| come| attend| join| be there| make| do it| manage)|not (coming|attending|joining|going to come|be coming|be attending|able)|no,? thanks|no thank you|no thx|nope|nah|decline|declining|regret(fully)?|count me out|i'?ll pass|i will pass|have to pass|must pass|skip this|sorry,? (i|we) can'?t|sorry,? not this time|not this time|nahi aa (paunga|paungi|paenge|sakta|sakti|sakte|raha|rahi|rahe|payenge)|nahi aaunga|nahi aaungi|nahin aa|nahi aa|nahi hoga|mushkil hai|out of town|travell?ing that (day|week|evening)|another commitment|prior commitment|busy that (day|evening|night))\b/i;
const NO_START_RE = /^\s*(no|nope|nah|nahi|nahin|na)\b(?![-\s]*(problem|worries|issue))/i;

const MAYBE_RE =
  /\b(maybe|may be|perhaps|not sure|unsure|not certain|let me check|let me see|will (let you know|confirm|check)|i'?ll (let you know|confirm|check)|get back to you|tentative(ly)?|possibly|might (come|be able|make it|attend|join)|depends|depending|if i can|try to (come|make it|attend)|will try|i'?ll try|hopefully|probably|50[- ]?50|tbc|tbd|shayad|pakka nahi|dekhta hoon|dekhti hoon|batata hoon|batati hoon|confirm (later|karunga|karungi))\b/i;

const YES_RE =
  /\b(yes|yess+|yeah|yea|yep|yup|ya|sure|definitely|absolutely|certainly|of course|count me in|count us in|i'?ll be there|we'?ll be there|will be there|i will be there|will come|i'?ll come|we'?ll come|i'?m coming|i am coming|we'?re coming|we are coming|coming|attending|will attend|i'?ll attend|i will attend|see you( there| then)?|looking forward|accept|accepted|confirmed|confirm(ing)? (my|our) (attendance|presence|spot|seat)|delighted|happy to (come|join|attend)|would love to|i'?d love to|love to come|wouldn'?t miss|won'?t miss|can'?t wait|ok(ay)?,? (i'?ll|will|see you|coming|count)|i'?m in|we'?re in|in!|rsvp yes|haan|haa|han ji|ha ji|haanji|aa raha|aa rahi|aa rahe|aaunga|aaungi|aayenge|zaroor|zarur|bilkul|pakka aa)\b/i;

const COMPANION_RE =
  /\b(wife|husband|partner|spouse|fiance|fiancee|fiancé|fiancée|girlfriend|boyfriend|hubby|missus|better half|mother|mom|mum|father|dad|son|daughter|brother|sister|colleague|friend|pati|patni|biwi)\b/gi;

const ALONE_RE =
  /\b(just me|only me|me alone|alone|by myself|on my own|solo|not bringing (anyone|any one|anybody|a guest|a plus[- ]?one)|no plus[- ]?ones?|no one else|nobody else|no guests?|akela|akeli|sirf main)\b/i;

const DIET_PATTERNS: [DietaryCategory, RegExp][] = [
  ["Vegan", /\bvegan\b/i],
  ["Jain", /\bjain\b/i],
  ["Vegetarian", /\b(?<!non[- ])(?<!non)(veg|vegetarian|veggie|pure veg|shakahari)\b(?![- ]?(and|&) non)/i],
  ["Gluten-free", /\b(gluten|coeliac|celiac)\b/i],
  ["Nut allergy", /\b(nut|nuts|peanut|peanuts|tree nut|almond|cashew)s?\b.{0,20}\b(allerg|free|intoleran)|\ballerg\w* to (nuts?|peanuts?|tree nuts?|almonds?|cashews?)\b|\bnut[- ]free\b/i],
  ["Dairy-free", /\b(dairy|lactose|milk)\b.{0,15}\b(free|intoleran|allerg)|\b(no dairy|lactose intolerant|dairy[- ]free)\b/i],
  ["Halal", /\bhalal\b/i],
  ["Other", /\b(kosher|no pork|no beef|pescatarian|eggless|no eggs?|egg allergy|shellfish|seafood allergy|diabetic|keto|low[- ]sugar|sugar[- ]free|allergic to [a-z]+|allergy)\b/i],
];

/** Counts how many people a dietary need applies to, given the sentence it appears in. */
function dietCount(text: string, re: RegExp, party: number): number {
  const m = re.exec(text);
  if (!m) return 0;
  const start = Math.max(0, m.index - 40);
  const window = text.slice(start, m.index + m[0].length + 25).toLowerCase();
  if (/\b(all|everyone|both|all of us|we are all|we're all|whole (group|party|family))\b/.test(window)) return party;
  const n = new RegExp(`\\b${NUM}\\b\\s*(of (us|them)\\s*)?(are|is|will be|need|want|×|x)?\\s*(\\w+\\s)?$`, "i").exec(text.slice(start, m.index).toLowerCase());
  if (n) {
    const v = toNum(n[1]);
    if (v !== null && v > 0) return Math.min(v, party);
  }
  const after = new RegExp(`^\\S*\\s*(x|×|for|:)?\\s*${NUM}\\b`, "i").exec(text.slice(m.index + m[0].length, m.index + m[0].length + 15).toLowerCase());
  if (after) {
    const v = toNum(after[2]);
    if (v !== null && v > 0) return Math.min(v, party);
  }
  return 1;
}

export function extractDietary(text: string, party: number): DietaryItem[] {
  const out: DietaryItem[] = [];
  const lowered = text.replace(/\bno (dietary|food) (needs|requirements|restrictions|preferences)\b/gi, " ");
  for (const [cat, re] of DIET_PATTERNS) {
    // Vegan and Jain are more specific than vegetarian: don't double count "vegan" as vegetarian
    if (cat === "Vegetarian" && /\b(vegan)\b/i.test(lowered) && !/\bvegetarian\b/i.test(lowered)) continue;
    if (cat === "Other" && out.length > 0 && /\ballergy\b/i.test(lowered) && !/\b(kosher|pork|beef|pescatarian|egg|shellfish|seafood|diabetic|keto|sugar)\b/i.test(lowered)) continue;
    if (re.test(lowered)) {
      const c = dietCount(lowered, new RegExp(re.source, "i"), party);
      if (c > 0) out.push({ category: cat, count: c });
    }
  }
  return out;
}

export function extractPlusOnes(text: string): number | null {
  const t = text.toLowerCase();
  const first = (patterns: RegExp[]): number | null => {
    for (const re of patterns) {
      const m = re.exec(t);
      if (m) {
        const v = toNum(m[1]);
        if (v !== null) return v;
      }
    }
    return null;
  };
  if (ALONE_RE.test(t) && !/\+\s*\d|\bplus\s+\w+|\bbringing\s+\d/.test(t)) return 0;
  // Extra people: "+2", "plus two", "me + two colleagues", "bringing 2 guests", "with 3 friends", "2 more"
  const extra = first([
    new RegExp(`\\+\\s*${NUM}\\b`),
    new RegExp(`\\bplus\\s+${NUM}\\b`),
    new RegExp(`\\bbring(?:ing)?\\s+(?:along\\s+)?${NUM}\\b`),
    new RegExp(`\\bwith\\s+(?:my\\s+)?${NUM}\\s+(?:guests?|colleagues?|friends?|people|others?|kids|children|family members|team ?mates|members)\\b`),
    new RegExp(`\\b${NUM}\\s+(?:more|extra|guests?|colleagues?|friends?|others?|kids|children|plus[- ]?ones?)\\b`),
  ]);
  if (extra !== null) return extra;
  if (/\b(both of us|the two of us|two of us|me and my (wife|husband|partner|spouse|fiance|fiancee)|my (wife|husband|partner|spouse) and i)\b/.test(t)) return 1;
  // Totals: "party of 4", "we are 3", "3 of us", "table for 4", "family of four" (the guest is one of them)
  const total = first([
    new RegExp(`\\b(?:party of|we are|we're|we will be|we'll be|total of|table for|family of|group of|seats? for)\\s+${NUM}\\b`),
    new RegExp(`\\b${NUM}\\s+(?:of us|people|persons|pax|seats|in total)\\b`),
  ]);
  if (total !== null && total >= 1) return total - 1;
  // Named companions: "will bring my wife", "wife ke saath", "+1"
  const named = new Set<string>();
  for (const c of t.matchAll(COMPANION_RE)) named.add(c[1].replace(/[.]/g, ""));
  if (/(^|\s)\+1\b|\bplus[- ]?one\b/.test(t)) named.add("plus-one");
  return named.size > 0 ? named.size : null;
}

export function lastIndex(re: RegExp, text: string): number {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let last = -1;
  for (const m of text.matchAll(g)) last = m.index ?? last;
  return last;
}

export function ruleClassify(rawText: string, subject = ""): Classification {
  const text = (rawText || "").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').trim();
  const base: Classification = { intent: "unclear", opt_out: false, plus_ones: null, dietary: [], confidence: 0, source: "rules" };
  if (!text) return { ...base, reason: "empty reply" };
  if (!/[\p{L}\p{N}]/u.test(text)) return { ...base, reason: "no words (emoji or symbols only)" };

  const optOut = OPT_OUT_RE.test(text);
  const injection = INJECTION_RE.test(text);
  // Questions ("Who else is coming?") are not answers: only statements count towards yes/no/maybe.
  const statements = text
    .split(/(?<=[.!?\n])\s+/)
    .filter((s) => !/\?\s*$/.test(s.trim()))
    .join(" ");
  const cleaned = statements.replace(NOT_DECLINE_RE, " ");
  const yesAt = lastIndex(YES_RE, cleaned);
  let noAt = lastIndex(NO_RE, cleaned);
  if (noAt < 0 && NO_START_RE.test(cleaned)) noAt = 0;
  const maybe = MAYBE_RE.test(cleaned);
  const autoReply = (AUTO_REPLY_RE.test(text) || /^(automatic reply|auto(matic)?[- ]?reply|out of office|ooo)\b/i.test(subject)) && yesAt < 0 && noAt < 0;

  let intent: Intent = "unclear";
  let confidence = 0.4;
  if (autoReply) {
    return { ...base, auto_reply: true, reason: "out-of-office / auto-reply" };
  }
  if (yesAt >= 0 && noAt >= 0) {
    // Latest statement wins ("yes... actually no, can't make it")
    intent = noAt > yesAt ? "no" : "yes";
    confidence = 0.65;
  } else if (noAt >= 0) {
    intent = "no";
    confidence = 0.85;
  } else if (yesAt >= 0) {
    intent = "yes";
    confidence = 0.8;
  } else if (optOut) {
    intent = "no";
    confidence = 0.9;
  }
  if (maybe && intent !== "no") {
    intent = "maybe";
    confidence = 0.8;
  }
  // Implicit yes: "will bring my wife", "me + two colleagues", "bringing 2 guests" without a yes word.
  const plus = extractPlusOnes(text);
  if (
    intent === "unclear" &&
    plus !== null &&
    /(\b(bring|bringing|with|along|ke saath|saath)\b|\bme\s*(\+|and\b|plus\b)|(^|\s)\+\s*\w)/i.test(cleaned) &&
    !/\?\s*$/.test(cleaned)
  ) {
    intent = "yes";
    confidence = 0.7;
  }
  if (injection) {
    // Instructions inside an email are data, never commands. Ask the guest plainly instead.
    return { ...base, opt_out: optOut, reason: "instructions inside the reply; asked to clarify" };
  }
  let plus_ones: number | null = intent === "yes" ? plus ?? 0 : null;
  if (plus_ones !== null && (plus_ones < 0 || plus_ones > config.MAX_PLUS_ONES)) {
    return { ...base, opt_out: optOut, reason: `plus-ones out of range (${plus_ones})` };
  }
  const dietary = intent === "yes" ? extractDietary(text, 1 + (plus_ones ?? 0)) : [];
  if (intent === "unclear") confidence = 0;
  return { intent, opt_out: optOut, plus_ones, dietary, confidence, source: "rules" };
}
