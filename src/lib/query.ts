/**
 * Search query helpers.
 *
 * Advanced YouTube Search supports a handful of YouTube-style "advanced" operators that
 * YouTube's own UI hides away, all of which can be mixed freely:
 *
 *   interview                     words → must appear (same as YouTube)
 *   "exact phrase"                quoted → channel/tag/title phrase match
 *   #hashtag                      tag → use the hashtag endpoint, not text search
 *   @handle                       channel-scoped text search
 *   +word  /  -word               force-include / exclude a word
 *   *                             wildcard (0–20 characters)
 *   after:2024-01-01              uploaded on/after a date
 *   before:2023  /  before:2023-06-01   uploaded before a date
 *   minviews:100k                 minimum view count (K/M/B suffixes ok)
 *   minratio:5%                   minimum likes-per-view ratio
 *   minlikes:1k                   minimum like count
 *   mincomments:50                minimum comment count
 *   minlength:4m  /  minlength:10m30s  /  maxlength:90s  (or a bare number = minutes)
 *   minperhour:500                at least N views for every hour since upload
 *   minrelevance:0.3              minimum relevance score (0–1)
 *   shorts / -shorts              restrict to / exclude Shorts (≤ 3 minutes)
 *   sort:relevance|views|ratio|perhour|newest|oldest|likes|comments
 *   order:… (alias of sort:)
 */

export interface QueryFilters {
  /** Plain query text (without UI operators) to send to the search API */
  text: string;
  /** Phrases & tags extracted from the text, used to boost/measure relevance */
  terms: string[];
  include: string[];
  exclude: string[];
  hashtag?: string;
  channelHandle?: string;
  after?: string;
  before?: string;
  minViews?: number;
  minRatio?: number;
  minLikes?: number;
  minComments?: number;
  minLength?: number;
  maxLength?: number;
  minPerHour?: number;
  minRelevance?: number;
  shorts?: "only" | "exclude";
  sort?: SortKey;
}

export type SortKey = "relevance" | "views" | "ratio" | "perhour" | "newest" | "oldest" | "likes" | "comments" | "duration";

export const SORT_META: Record<SortKey, { label: string; hint: string }> = {
  relevance: { label: "Smart relevance", hint: "Matches in the title + your filters + popularity" },
  views: { label: "Most viewed", hint: "Total views" },
  ratio: { label: "Best liked (likes / views)", hint: "Quality signal that ignores video age" },
  perhour: { label: "Most views per hour since upload", hint: "Surfaces hidden gems and fresh hits" },
  newest: { label: "Newest first", hint: "Upload date" },
  oldest: { label: "Oldest first", hint: "Upload date" },
  likes: { label: "Most liked", hint: "Total likes" },
  comments: { label: "Most discussed", hint: "Total comments" },
  duration: { label: "Longest first", hint: "Video duration" },
};

const SORT_ALIASES: Record<string, SortKey> = {
  relevance: "relevance",
  relevance2: "relevance",
  views: "views",
  view: "views",
  ratio: "ratio",
  vibe: "ratio",
  perhour: "perhour",
  efficiency: "perhour",
  newest: "newest",
  date: "newest",
  recent: "newest",
  oldest: "oldest",
  likes: "likes",
  comments: "comments",
  duration: "duration",
  length: "duration",
};

/** Parse a human quantity: "100k", "1.5M", "2,400", "5%" (→ 5), "4m" is handled by parseLength. */
export function parseQuantity(raw: string): number | undefined {
  const s = raw.trim().replace(/,/g, "").replace(/%$/, "");
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([kmb])?$/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return undefined;
  const mult = m[2] ? { k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase() as "k" | "m" | "b"] : 1;
  return n * mult;
}

/** Parse a length: "4m", "10m30s", "90s", "1h2m", "4:30", or a bare number of minutes. */
export function parseLength(raw: string): number | undefined {
  const s = raw.trim().toLowerCase();
  const clock = s.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] ? Number(clock[3]) : undefined];
    return c !== undefined ? a * 3600 + b * 60 + c : a * 60 + b;
  }
  const m = s.match(/^(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m(?!s))?(?:(\d+(?:\.\d+)?)s)?$/);
  if (!m || (!m[1] && !m[2] && !m[3])) {
    const bare = s.match(/^\d+(?:\.\d+)?$/);
    return bare ? Number(s) * 60 : undefined;
  }
  return (Number(m[1] ?? 0) || 0) * 3600 + (Number(m[2] ?? 0) || 0) * 60 + (Number(m[3] ?? 0) || 0);
}

/** Parse a date: "2024", "2024-06", "2024-06-15" → ISO string (start of that period). */
export function parseDate(raw: string): string | undefined {
  const m = raw.trim().match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/);
  if (!m) return undefined;
  const y = Number(m[1]);
  const mo = m[2] ? Number(m[2]) : 1;
  const d = m[3] ? Number(m[3]) : 1;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return undefined;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return Number.isNaN(dt.getTime()) ? undefined : dt.toISOString();
}

const OPERATORS = new Set([
  "after",
  "before",
  "minviews",
  "maxviews",
  "minratio",
  "minlikes",
  "maxlikes",
  "mincomments",
  "maxcomments",
  "minlength",
  "maxlength",
  "minperhour",
  "minrelevance",
  "sort",
  "order",
]);

/** Strip UI operators out of a query string (used for the visible query echo). */
export function stripOperators(q: string): string {
  const tokens = q.match(/"[^"]*"?|[^\s"]+/g) ?? [];
  return tokens
    .filter((t) => !/^-?shorts$/i.test(t))
    .filter((t) => !/^(?:after|before):.+$/i.test(t))
    .filter((t) => !/^(?:min|max)(?:views|ratio|likes|comments|length|perhour|relevance):.+$/i.test(t))
    .filter((t) => !/^(?:sort|order):.+$/i.test(t))
    .join(" ")
    .trim();
}

/**
 * Split a query into an API-ready text string plus client-side filters.
 * Unrecognised operators are left in the text so YouTube gets a fair shot.
 */
export function parseQuery(raw: string): QueryFilters {
  const tokens = raw.match(/"[^"]*"?|[^\s"]+/g) ?? [];
  const f: QueryFilters = { text: "", terms: [], include: [], exclude: [] };
  const textTokens: string[] = [];

  for (const token of tokens) {
    if (token.startsWith('"')) {
      const phrase = token.replace(/^"|"$/g, "").trim();
      if (phrase) {
        textTokens.push(`"${phrase}"`);
        f.terms.push(phrase.toLowerCase());
      }
      continue;
    }

    if (token === "*") continue; // wildcard is only meaningful client-side; harmless to drop

    if (/^-?shorts$/i.test(token)) {
      f.shorts = token.startsWith("-") ? "exclude" : "only";
      continue;
    }

    if (/^#[^\s#]+$/.test(token)) {
      const tag = token.slice(1);
      if (!f.hashtag && /^[\p{L}\p{N}_]{1,100}$/u.test(tag)) {
        f.hashtag = tag;
        continue;
      }
    }

    if (/^@[\w.-]+$/.test(token) && !f.channelHandle) {
      f.channelHandle = token.slice(1);
      continue;
    }

    const negated = token.startsWith("-") && token.length > 1 && !OPERATORS.has(token.slice(1, token.indexOf(":")).toLowerCase());
    if (negated) {
      const word = token.slice(1).replace(/^"|"$/g, "").toLowerCase();
      if (word) f.exclude.push(word);
      continue;
    }

    if (token.startsWith("+") && token.length > 1) {
      const word = token.slice(1).replace(/^"|"$/g, "");
      if (word) {
        f.include.push(word.toLowerCase());
        textTokens.push(word);
      }
      continue;
    }

    const op = token.match(/^([a-z]+):(.+)$/i);
    if (op) {
      const key = op[1].toLowerCase();
      const val = op[2];
      switch (key) {
        case "after": {
          const d = parseDate(val);
          if (d) {
            f.after = d;
            continue;
          }
          break;
        }
        case "before": {
          const d = parseDate(val);
          if (d) {
            f.before = d;
            continue;
          }
          break;
        }
        case "minviews": {
          const n = parseQuantity(val);
          if (n !== undefined) {
            f.minViews = n;
            continue;
          }
          break;
        }
        case "minratio": {
          const n = parseQuantity(val);
          if (n !== undefined) {
            f.minRatio = val.endsWith("%") ? n / 100 : n > 1 ? n / 100 : n;
            continue;
          }
          break;
        }
        case "minlikes": {
          const n = parseQuantity(val);
          if (n !== undefined) {
            f.minLikes = n;
            continue;
          }
          break;
        }
        case "mincomments": {
          const n = parseQuantity(val);
          if (n !== undefined) {
            f.minComments = n;
            continue;
          }
          break;
        }
        case "minlength": {
          const n = parseLength(val);
          if (n !== undefined) {
            f.minLength = n;
            continue;
          }
          break;
        }
        case "maxlength": {
          const n = parseLength(val);
          if (n !== undefined) {
            f.maxLength = n;
            continue;
          }
          break;
        }
        case "minperhour": {
          const n = parseQuantity(val);
          if (n !== undefined) {
            f.minPerHour = n;
            continue;
          }
          break;
        }
        case "minrelevance": {
          const n = parseQuantity(val);
          if (n !== undefined) {
            f.minRelevance = Math.max(0, Math.min(1, val.endsWith("%") ? n / 100 : n));
            continue;
          }
          break;
        }
        case "sort":
        case "order": {
          const s = SORT_ALIASES[val.toLowerCase()];
          if (s) {
            f.sort = s;
            continue;
          }
          break;
        }
        default:
          break;
      }
    }

    textTokens.push(token);
  }

  f.text = textTokens.join(" ").trim();
  // Relevance terms: the API text minus quoted phrases, plus included words.
  for (const t of f.text.toLowerCase().split(/\s+/)) {
    const w = t.replace(/^["+]|["]$/g, "");
    if (w && w !== "*" && !f.terms.includes(w)) f.terms.push(w);
  }
  return f;
}

/** Case-insensitive term hit ratio (with light stemming-ish prefix matching) for 0–1 relevance. */
export function relevanceScore(title: string, terms: string[]): number {
  if (terms.length === 0) return 1;
  const t = title.toLowerCase();
  let hits = 0;
  let total = 0;
  for (const term of terms) {
    // treat a bare word as a prefix match so "guitar" hits "guitars"/"guitarist"
    const words = term.split(/\s+/);
    const wordHits = words.filter((w) => t.includes(w)).length;
    if (wordHits === words.length) hits += 1;
    else if (wordHits > 0 && words.length > 1) hits += wordHits / words.length;
    total += 1;
  }
  return total === 0 ? 1 : hits / total;
}
