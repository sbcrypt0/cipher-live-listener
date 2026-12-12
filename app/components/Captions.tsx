"use client";

import { useEffect, useRef, useState } from "react";

// Full-screen captions for a projector or split-screen setup: large, high-contrast
// text arranged top-to-bottom across the whole window, with Cipher's latest post
// pinned at the top. Display only: no extra API calls, nothing saved.

/** A piece of a line said by one speaker, e.g. "Speaker 1:" + "hello". */
export type CaptionPart = { label?: string; colour?: string; text: string };
export type CaptionLine = { id: string; parts: CaptionPart[] };
export type CaptionCipherMessage = { id: string; message: string; at?: string };

type Props = {
  lines: CaptionLine[];
  /** Words still being spoken, not yet finalised. */
  partial: string;
  /** Up to the last 5 Cipher posts, newest first. */
  cipherMessages: CaptionCipherMessage[];
  live: boolean;
  onExit: () => void;
};

// Tailwind only includes classes it can see written out in full, so the
// sizes are listed here rather than built from a number.
const SIZES = ["text-2xl", "text-3xl", "text-4xl", "text-5xl", "text-6xl", "text-7xl"];
const DEFAULT_SIZE = 2; // text-4xl fits a half-screen split well out of the box

export default function Captions({ lines, partial, cipherMessages, live, onExit }: Props) {
  const [size, setSize] = useState(DEFAULT_SIZE);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const cipherRef = useRef<HTMLDivElement | null>(null);

  const bigger = () => setSize((s) => Math.min(s + 1, SIZES.length - 1));
  const smaller = () => setSize((s) => Math.max(s - 1, 0));

  // Keyboard: Esc leaves captions, + and - change the text size (ignoring
  // Ctrl/Cmd/Alt so browser zoom shortcuts still work normally).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onExit();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") {
        setSize((s) => Math.min(s + 1, SIZES.length - 1));
      } else if (e.key === "-" || e.key === "_") {
        setSize((s) => Math.max(s - 1, 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);

  // Track fullscreen state and leave fullscreen cleanly if captions closes.
  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };
  }, []);

  // Keep the latest speech in view once the transcript fills the screen.
  useEffect(() => {
    const el = transcriptRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [lines, partial, size]);

  // Keep Cipher's newest comment visible at the top of the Cipher stack.
  useEffect(() => {
    const el = cipherRef.current;
    if (!el) return;
    el.scrollTop = 0;
  }, [cipherMessages]);

  const toggleFullScreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      // Hides the browser's tabs and address bar. Some browsers refuse; that's fine.
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Live captions"
    >
      {/* Controls: faint until hovered, so they don't distract the room. */}
      <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 border-b border-neutral-900 px-6 py-3 opacity-50 hover:opacity-100 transition-opacity">
        <span className="mr-auto flex items-center gap-2 text-sm text-neutral-400">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${live ? "bg-red-500" : "bg-neutral-600"}`}
          />
          {live ? "Live captions" : "Not listening"}
        </span>
        <button
          onClick={smaller}
          disabled={size === 0}
          aria-label="Smaller text"
          className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40"
        >
          A−
        </button>
        <button
          onClick={bigger}
          disabled={size === SIZES.length - 1}
          aria-label="Bigger text"
          className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40"
        >
          A+
        </button>
        <button
          onClick={toggleFullScreen}
          className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700"
        >
          {isFullscreen ? "Exit full screen" : "Full screen"}
        </button>
        <button
          onClick={onExit}
          className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700"
        >
          Exit (Esc)
        </button>
      </div>

      {/* Cipher's last 5 comments stacked at the top, newest first. */}
      {cipherMessages.length > 0 && (
        <div
          ref={cipherRef}
          className="shrink-0 max-h-[45vh] overflow-y-auto border-b border-emerald-800/80 bg-neutral-950/90 px-6 sm:px-8 py-4 space-y-2.5"
        >
          {cipherMessages.map((item, i) => (
            <div
              key={item.id}
              className={`rounded-lg border px-4 py-3 leading-snug break-words ${
                i === 0
                  ? "border-emerald-700 bg-emerald-950/70 text-xl sm:text-2xl text-white"
                  : "border-neutral-800 bg-neutral-900/70 text-base sm:text-lg text-neutral-300"
              }`}
            >
              <span className={`font-bold ${i === 0 ? "text-emerald-400" : "text-emerald-500/80"}`}>
                Cipher:{" "}
              </span>
              {item.message}
              {item.at && (
                <span className="ml-2 text-xs text-neutral-500 align-middle">{item.at}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Live transcript fills the entire screen from top to bottom, scrolling as it grows. */}
      <div
        ref={transcriptRef}
        className={`flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-4 font-medium leading-snug break-words ${SIZES[size]}`}
      >
        {lines.length === 0 && !partial && (
          <p className="text-neutral-600">
            {live ? "Waiting for speech…" : "Press Esc, then Start listening."}
          </p>
        )}
        {lines.map((line, i) => (
          <p key={line.id} className={i < lines.length - 3 ? "text-neutral-400" : "text-white"}>
            {line.parts.map((part, j) => (
              <span key={j}>
                {part.label && (
                  <span className={`font-bold ${part.colour ?? ""}`}>{part.label}: </span>
                )}
                {part.text}{" "}
              </span>
            ))}
          </p>
        ))}
        {partial && <p className="text-neutral-300 italic">{partial}</p>}
      </div>
    </div>
  );
}
