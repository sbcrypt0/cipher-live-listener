// Tests for app/lib/gateResponse.ts, using fake Claude replies.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readGateReply } from "../app/lib/gateResponse.ts";

test("plain reply without search", () => {
  const { decision, parsed } = readGateReply([
    { type: "text", text: '{"should_post": false, "message": "", "reason": "small talk"}' },
  ]);
  assert.equal(parsed, true);
  assert.equal(decision.should_post, false);
  assert.equal(decision.searched, false);
  assert.deepEqual(decision.sources, []);
});

test("searched reply: ignores the preamble, joins split text, keeps cited sources", () => {
  const { decision } = readGateReply([
    { type: "text", text: "I'll look that up {maybe}." },
    { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "latest claude model" } },
    {
      type: "web_search_tool_result",
      content: [
        { type: "web_search_result", url: "https://example.com/a", title: "Result A" },
        { type: "web_search_result", url: "https://example.com/b", title: "Result B" },
      ],
    },
    { type: "text", text: '{"should_post": true, "message": "The newest is ' },
    {
      type: "text",
      text: "Opus 5.5",
      citations: [
        { type: "web_search_result_location", url: "https://www.anthropic.com/news", title: "News" },
      ],
    },
    { type: "text", text: '.", "reason": "asked directly"}' },
  ]);
  assert.equal(decision.should_post, true);
  assert.equal(decision.message, "The newest is Opus 5.5.");
  assert.equal(decision.searched, true);
  assert.deepEqual(decision.sources, [{ url: "https://www.anthropic.com/news", title: "News" }]);
});

test("no citations: falls back to top results, max two, web links only", () => {
  const { decision } = readGateReply([
    { type: "server_tool_use", id: "s1", name: "web_search", input: {} },
    {
      type: "web_search_tool_result",
      content: [
        { url: "javascript:alert(1)", title: "Bad" },
        { url: "https://one.example", title: "One" },
        { url: "https://one.example", title: "Duplicate" },
        { url: "https://two.example", title: "" },
        { url: "https://three.example", title: "Three" },
      ],
    },
    { type: "text", text: '{"should_post": true, "message": "Yes.", "reason": "x"}' },
  ]);
  assert.deepEqual(decision.sources, [
    { url: "https://one.example", title: "One" },
    { url: "https://two.example", title: "https://two.example" },
  ]);
});

test("failed search (error object) and staying quiet: no sources", () => {
  const { decision } = readGateReply([
    { type: "server_tool_use", id: "s1", name: "web_search", input: {} },
    { type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code: "unavailable" } },
    { type: "text", text: '{"should_post": true, "message": "Not sure, but probably yes.", "reason": "search failed"}' },
  ]);
  assert.equal(decision.should_post, true);
  assert.deepEqual(decision.sources, []);
});

test("garbage reply is reported, not posted", () => {
  const { decision, parsed, rawLength } = readGateReply([{ type: "text", text: "Sorry, I can't" }]);
  assert.equal(parsed, false);
  assert.equal(decision.should_post, false);
  assert.equal(rawLength, 14);
});
