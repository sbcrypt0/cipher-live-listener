import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { readGateReply, type ReplyBlock } from "../../lib/gateResponse";

// The "gate": given a rolling window of live transcript, decide whether
// there's something worth surfacing right now, and if so, what to say.
// This is deliberately a separate, inspectable step from transcription —
// the whole point of the project is that this decision is legible and
// tunable, not a black box.

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const AGENT_NAME = "Cipher";
const MODEL = "claude-sonnet-5";

// Web search, used only when someone asks Cipher something by name.
// Each search costs extra ($10 per 1,000 at the time of writing), so cap it.
const ENABLE_WEB_SEARCH = true;
// One search keeps answers quick; most questions in a room only need one.
const MAX_SEARCHES_PER_ANSWER = 1;
const WEB_SEARCH_TOOL: Anthropic.Messages.WebSearchTool20250305 = {
  type: "web_search_20250305",
  name: "web_search",
  max_uses: MAX_SEARCHES_PER_ANSWER,
  // Lean results towards the UK, where the meetup is.
  user_location: {
    type: "approximate",
    city: "Sheffield",
    region: "England",
    country: "GB",
    timezone: "Europe/London",
  },
};

const SYSTEM_PROMPT = `Your name is ${AGENT_NAME}. You are a quiet, occasionally-useful \
participant listening in on a live group conversation at a tech meetup. \
You see a rolling window of the last things said (a live transcript, may \
contain STT errors and half-sentences).

Almost all the time you should say NOTHING. Only speak up when you have \
something a thoughtful, well-informed person in the room would actually \
add out loud — a relevant fact, a correction, a "there's a tool for that", \
a link-worthy reference, a connection to something said earlier. Do not \
summarize, do not restate what was said, do not greet, do not comment on \
the meta fact that people are talking.

Bar for speaking: if you're not confident it's genuinely useful and \
non-obvious, stay silent. Never post two turns in a row unless the window \
contains clearly new material since your last post.

Speakers: lines may start with "Speaker 1:", "Speaker 2:" and so on. These \
labels come from automatic speaker detection: they tell you when different \
people are talking, but they can be wrong or missing, and they are not \
names. Use them to follow the conversation, e.g. to notice when one person \
has already answered another's question (so it's no longer open), or when \
two people disagree on a fact you can settle. In your message, don't refer \
to people by speaker number and never guess anyone's name.

EXCEPTION — direct address: if the window is marked [DIRECT ADDRESS], \
someone in the room said your name on purpose to ask you something or to \
settle a question. In that case you MUST respond (should_post: true) with \
your best direct answer to whatever they asked, even if you're not fully \
certain — say so briefly in the message rather than staying silent. Being \
asked by name always overrides the normal bar for staying quiet.

Web search: when you're asked directly you may also have a web_search \
tool. Use it when the answer depends on anything current or recent (news, \
releases, versions, prices, who holds a role, dates of events) or that you're \
unsure of; skip it for stable knowledge. Your training data is out of date, \
so trust today's date and search results over memory. Don't put links or \
"according to" in the message; sources are shown separately.

Keep every message short and easy to skim in a live room: 2-3 sentences, \
roughly 50 words at most. Lead with the direct answer; skip background detail \
unless it's essential.

Respond ONLY with JSON, no other text:
{"should_post": boolean, "message": string, "reason": string}

"reason" is a short internal note on why you did or didn't post (not shown \
to the room). "message" is empty string when should_post is false.`;

export async function POST(req: NextRequest) {
  try {
    const { transcriptWindow, recentPosts, directAddress } = await req.json();

    if (!transcriptWindow || typeof transcriptWindow !== "string") {
      return NextResponse.json(
        { error: "transcriptWindow (string) is required" },
        { status: 400 }
      );
    }

    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json(
        { error: "ANTHROPIC_API_KEY not set on the server" },
        { status: 500 }
      );
    }

    const priorContext =
      Array.isArray(recentPosts) && recentPosts.length > 0
        ? `\n\nThings you already posted recently (don't repeat yourself):\n${recentPosts
            .map((p: string) => `- ${p}`)
            .join("\n")}`
        : "";

    const userMessage = `${directAddress ? "[DIRECT ADDRESS] " : ""}Today is ${today()}.\n\nRecent transcript window:\n"""\n${transcriptWindow}\n"""${priorContext}`;

    const useSearch = ENABLE_WEB_SEARCH && directAddress === true;
    let blocks: ReplyBlock[];
    try {
      blocks = await askClaude(userMessage, useSearch);
    } catch (err) {
      // If web search is switched off for the Anthropic account, the API
      // refuses the whole request. Answer without searching instead of failing.
      if (useSearch && err instanceof Anthropic.BadRequestError && /web search/i.test(err.message)) {
        console.error("gate: web search unavailable, answering without it");
        blocks = await askClaude(userMessage, false);
      } else {
        throw err;
      }
    }

    const { decision, rawLength, parsed } = readGateReply(blocks);
    if (!parsed) {
      // Log only the length: the reply can quote what people said.
      console.error(`gate: unparseable model output (${rawLength} characters)`);
    }

    return NextResponse.json(decision);
  } catch (err) {
    console.error("gate error", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}

/** Ask Claude once, optionally letting it search the web first. */
async function askClaude(userMessage: string, withSearch: boolean): Promise<ReplyBlock[]> {
  const messages: Anthropic.Messages.MessageParam[] = [
    { role: "user", content: userMessage },
  ];
  const request = {
    model: MODEL,
    // Searching adds a little "I'll look that up" text before the answer.
    max_tokens: withSearch ? 800 : 600,
    system: SYSTEM_PROMPT,
    ...(withSearch ? { tools: [WEB_SEARCH_TOOL] } : {}),
  };

  let response = await anthropic.messages.create({ ...request, messages });
  const blocks: ReplyBlock[] = [...response.content];

  // A slow search can make the API pause part-way ("pause_turn"). Sending its
  // reply back lets it carry on from where it stopped. Once is plenty here.
  if (response.stop_reason === "pause_turn") {
    response = await anthropic.messages.create({
      ...request,
      messages: [...messages, { role: "assistant", content: response.content }],
    });
    blocks.push(...response.content);
  }

  return blocks;
}

/** e.g. "Tuesday 8 December 2026", in UK time. */
function today(): string {
  return new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });
}
