# Cipher: a live listener for meetups

Cipher listens to a live conversation, transcribes it in real time, and decides
for itself whether anything worth adding has come up: a relevant fact, a
correction, or a "there's a tool for that". Most of the time it stays quiet.
Say its name ("Cipher, ...") and it will answer you directly.

Built as a v0.5 for the Steel City AI community.
The aim is to make sessions more useful for the people who attend.

## How it works

```
mic → ElevenLabs Scribe v3 Live (live speech-to-text + speaker labels)
    → rolling 30-second transcript window, e.g. "Speaker 1: ..." / "Speaker 2: ..." 
    → "the gate": Claude decides should_post (yes/no) + message + reason
    → shown on the page, with every decision logged (including "stayed quiet")
```

Transcription and decision-making are deliberately separate steps. A
single all-in-one model (e.g. Gemini Live's "proactive audio") would also have
worked, but keeping the decision as its own readable prompt means the logic
for *when to speak* can be inspected, explained and tuned.

| Piece | Where |
| --- | --- |
| Mic capture + live transcription | `app/page.tsx` (ElevenLabs `useScribe` hook) |
| Short-lived ElevenLabs token (keeps the real key on the server) | `app/api/scribe-token/route.ts` |
| Speaker labels (diarization) added around the ElevenLabs SDK | `app/lib/diarization.ts` |
| The gate: Cipher's instructions and the Claude call | `app/api/gate/route.ts` |

### When Cipher speaks
- **Unprompted:** only if it's confident it can add something useful and
  non-obvious. Never summarises, greets, or repeats what was said.
- **When addressed by name:** always answers, even if unsure. The wake word
  also matches common transcription spellings (Cypher, Sypher, Cifer, Syfer),
  and it responds after ~0.8s instead of the usual ~3s pause.
- Answers are kept to 2–3 sentences so they can be skimmed in a live room.

### Who said what (speaker labels)
Scribe v3 Live can label each word with a speaker ("speaker 0", "speaker 1"...),
which ElevenLabs calls **diarization**. Their JS/React SDK doesn't support it
yet, so `app/lib/diarization.ts` adds it without replacing the SDK:
- it adds `diarize=true` to the connection address the SDK builds, and
- it listens on the same connection for the `diarized_transcript` and
  `speakers_merged` messages the SDK ignores.

Each finalised line is matched to its labels by `segment_index`. When
ElevenLabs decides two speaker IDs were the same person, earlier lines are
re-labelled. Cipher sees the window as "Speaker 1: ...", "Speaker 2: ..." lines,
so it can tell when a question has already been answered or two people
disagree. Labels are anonymous; they're never turned into names.

Switch it off with `ENABLE_DIARIZATION = false` in `app/page.tsx`. Each press
of **Start listening** begins a fresh transcript, because ElevenLabs restarts
its line and speaker numbers every session.

### Timing
- After a natural pause (~3s), the latest 30 seconds of transcript go to the gate.
- At most one unprompted check every 15s, so a busy room doesn't spam it.
- In a noisy room the transcriber never hears a pause, so any speech that
  hasn't been finalised after 6s is finalised anyway.

### Web search (questions asked by name)
- When someone says "Cipher", the gate can search the web before answering,
  at most 1 search per question (keeps answers quick). Unprompted remarks never search, so they
  stay fast and cheap.
- Every check is also told today's date, so Cipher doesn't assume it's still
  the year its training data ends.
- Up to two source links appear under an answer that used search.
- Cost: Anthropic charges $10 per 1,000 searches on top of normal token use.
- Privacy: the search query is based on what was said, so it is sent to
  Anthropic's search provider. Nothing is stored by Cipher itself.
- If web search is switched off for the Anthropic account, Cipher answers
  without it. To switch it off yourself, set `ENABLE_WEB_SEARCH = false` in
  `app/api/gate/route.ts`.
### Captions mode
- Press **C** (or the **Captions** button) for a full-screen, large-text view
  of the live transcript, made for a projector or TV. Esc leaves it.
- **A−/A+** (or the - and + keys) change the text size; **Full screen** hides
  the browser's tabs and address bar (Esc leaves full screen first).
- Fills the window top-to-bottom with the live transcript (with speaker
  colours and labels), auto-scrolling as people speak, with Cipher's last 5
  posts stacked at the top. No extra API calls or cost.

## Running it

```bash
npm install
cp .env.local.example .env.local
# add your keys to .env.local:
#   ELEVENLABS_API_KEY=...   (Speech to Text access)
#   ANTHROPIC_API_KEY=...
npm run dev
```

Open http://localhost:3000, click **Start listening** and allow mic access.

Run `npm test` to check the code that reads Claude's replies (no API calls).

## What testing has shown so far
- Ignored an unrelated TV argument playing in the background.
- Gave accurate, specific answers to tool questions (API testing, free hosting).
- When several points came up at once, it answered only one.
- Narrating a test out loud ("now I'm testing corrections...") made it treat the
  whole window as demo chatter and miss real errors next to it.
- Auto language detection once transcribed "Cipher" as Russian, so the
  language is now fixed to English.
- Continuous background audio meant no lines were ever finalised, so Cipher was
  never consulted. This is what the 6-second forced finalise fixes.
- A laptop mic only reliably picks up speakers close to it.

## Planned: saving what's said

Right now Cipher keeps the transcript only in the browser tab, and it's gone
when the page closes. The plan is to start saving each session's transcript.

**Why:** at the first demo (19 Nov 2026), attendees asked for:
- **Saved, searchable sessions**, so people can look back at what was
  discussed, including anyone who missed the session.
- **Settling disputes** about what was actually said in a past meeting.
- **A cleanup pass after the session**: a tidy recap of topics, technical
  terms and links, which needs the full transcript to exist after the
  session ends.

A 30-second memory is enough for live remarks, but every one of these
requests needs the whole session to be kept.

**Ground rules before this ships:**
- **Tell the room.** Announce at the start of each session that the
  conversation is being transcribed and saved, and show it on screen.
- **Text only.** Save the transcript, never the audio. Speakers stay as
  "Speaker 1", "Speaker 2" and so on; Cipher never guesses names.
- **An off switch.** A "don't save this session" option, and a way to stop
  saving mid-session if someone asks.
- **Decide where it lives and for how long**, who can read it, and how a
  person can ask for something they said to be removed. Transcripts of
  identifiable people count as personal data under UK GDPR.
- **Keep keys and transcripts out of git.** Saved sessions must never be
  committed to this public repo.

- **Room audio:** a laptop mic isn't enough for a whole table. A USB
  conference speakerphone is the likely fix.
- **Background noise filter:** ElevenLabs offers one, but it can't be used at
  the same time as speaker labels, and the React hook doesn't expose it yet.
- **Speaker labels** are best-effort: they can be missing for the first moment
  of a line, wrong when voices are similar, and revised later.
- **Output:** posts to this page only. Discord integration comes later.
- **Memory:** Cipher only sees the last ~30 seconds of conversation, and
  nothing is saved after the page closes (see "Planned: saving what's said").
- Text only, no spoken replies.

Ideas and feedback from the community are very welcome.
