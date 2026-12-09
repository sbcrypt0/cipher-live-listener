// Turns Claude's raw reply into Cipher's decision: post or not, what to say,
// and (when it searched the web) which pages the answer came from.
//
// Kept separate from the API route so it can be tested on its own with fake
// replies, without calling Claude or spending money.

/** A web page Cipher's answer was based on. */
export type Source = { url: string; title: string };

export type GateDecision = {
  should_post: boolean;
  message: string;
  reason?: string;
  sources: Source[];
  searched: boolean;
};

/**
 * The parts of a reply block we care about. Claude's reply is a list of
 * blocks: text, a search it ran ("server_tool_use"), that search's results
 * ("web_search_tool_result"), more text, and so on.
 */
export type ReplyBlock = {
  type: string;
  text?: string;
  citations?: Array<{ type: string; url?: string; title?: string | null }> | null;
  content?: unknown;
};

// Enough to check an answer, without cluttering the screen.
const MAX_SOURCES = 2;

const SEARCH_BLOCK_TYPES = new Set(["server_tool_use", "web_search_tool_result"]);

export function readGateReply(blocks: ReplyBlock[]): {
  decision: GateDecision;
  /** Length of the text we tried to read, for logging when it fails. */
  rawLength: number;
  parsed: boolean;
} {
  // Only read the text after the last search: anything before it is Claude
  // saying what it's about to look up, not its answer.
  let lastSearchIndex = -1;
  blocks.forEach((b, i) => {
    if (SEARCH_BLOCK_TYPES.has(b.type)) lastSearchIndex = i;
  });
  const searched = lastSearchIndex >= 0;
  const answerBlocks = blocks
    .slice(lastSearchIndex + 1)
    .filter((b) => b.type === "text" && typeof b.text === "string");

  // With search on, one answer can arrive split across several text blocks
  // (each cited sentence is its own block), so glue them back together.
  const raw = answerBlocks.map((b) => b.text).join("");

  let decision: GateDecision;
  let parsed = true;
  try {
    // Take just the {...} part, in case the reply has extra text or code fences.
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("no JSON object");
    const json = JSON.parse(raw.slice(start, end + 1));
    decision = {
      should_post: json.should_post === true,
      message: typeof json.message === "string" ? json.message : "",
      reason: typeof json.reason === "string" ? json.reason : undefined,
      sources: [],
      searched,
    };
  } catch {
    parsed = false;
    decision = {
      should_post: false,
      message: "",
      reason: `unparseable model output: ${raw.slice(0, 200)}`,
      sources: [],
      searched,
    };
  }

  if (decision.should_post && searched) {
    decision.sources = pickSources(blocks, answerBlocks);
  }

  return { decision, rawLength: raw.length, parsed };
}

/**
 * Prefer the pages Claude actually cited in its answer. If it cited none,
 * fall back to the top search results it was given.
 */
function pickSources(allBlocks: ReplyBlock[], answerBlocks: ReplyBlock[]): Source[] {
  const found: Source[] = [];
  const add = (url: unknown, title: unknown) => {
    if (typeof url !== "string" || !isWebLink(url)) return;
    if (found.some((s) => s.url === url)) return;
    if (found.length >= MAX_SOURCES) return;
    found.push({ url, title: typeof title === "string" && title ? title : url });
  };

  for (const b of answerBlocks) {
    for (const c of b.citations ?? []) {
      if (c.type === "web_search_result_location") add(c.url, c.title);
    }
  }

  if (found.length === 0) {
    for (const b of allBlocks) {
      // On a failed search, content is a single error object, not a list.
      if (b.type !== "web_search_tool_result" || !Array.isArray(b.content)) continue;
      for (const r of b.content as Array<{ url?: unknown; title?: unknown }>) {
        add(r.url, r.title);
      }
    }
  }

  return found;
}

/** Only real web pages: never a "javascript:" or other odd link. */
function isWebLink(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}
