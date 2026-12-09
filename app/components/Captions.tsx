"use client";

import { useEffect, useState } from "react";

// Full-screen captions for a projector or big TV: large, high-contrast text
// showing the last few lines of what's being said, plus Cipher's latest post.
// Everything here is display only: no extra API calls, nothing saved.

/** A piece of a line said by one speaker, e.g. "Speaker 1:" + "hello". */
export type CaptionPart = { label?: string; colour?: string; text: string };
export type CaptionLine = { id: string; parts: CaptionPart[] };

type Props = {
  lines: CaptionLine[];
  /** Words still being spoken, not yet finalised. */
  partial: string;
  cipherMessage?: string;
  live: boolean;
  onExit: () => void;
};

// Tailwind only includes classes it can see written out in full, so the
// sizes are listed here rather than built from a number.
const SIZES = ["text-3xl", "text-4xl", "text-5xl", "text-6xl", "text-7xl"];
const DEFAULT_SIZE = 2;

export default function Captions({ lines, partial, cipherMessage, live, onExit }: Props) {
  const [size, setSize] = useState(DEFAULT_SIZE);
  const bigger = () => setSize((s) => Math.min(s + 1, SIZES.length - 1));
  const smaller = () => setSize((s) => Math.max(s - 1, 0));

  // Keyboard: Esc leaves captions, + and - change the text size.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onExit();
      else if (e.key === "+" || e.key === "=") bigger();
      else if (e.key === "-" || e.key === "_") smaller();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onExit]);

  const fullScreen = () => {
    // Hides the browser's tabs and address bar. Some browsers refuse; that's fine.
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
      role="dialog"
      aria-label="Live captions"
    >
      {/* Controls: faint until hovered, so they don't distract the room. */}
      <div className="flex items-center justify-end gap-2 p-4 opacity-40 hover:opacity-100 transition-opacity">
        <span className="mr-auto flex items-center gap-2 text-sm text-neutral-400">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${live ? "bg-red-500" : "bg-neutral-600"}`}
          />
          {live ? "Live captions" : "Not listening"}
        </span>
        <button onClick={smaller} aria-label="Smaller text" className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700">
          A−
        </button>
        <button onClick={bigger} aria-label="Bigger text" className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700">
          A+
        </button>
        <button onClick={fullScreen} className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700">
          Full screen
        </button>
        <button onClick={onExit} className="rounded px-3 py-1 bg-neutral-800 hover:bg-neutral-700">
          Exit (Esc)
        </button>
      </div>

      {/* Newest text sits at the bottom, like TV subtitles; older lines fade. */}
      <div
        className={`flex-1 flex flex-col justify-end gap-4 overflow-hidden px-10 pb-8 font-medium leading-tight ${SIZES[size]}`}
      >
        {lines.length === 0 && !partial && (
          <p className="text-neutral-600">
            {live ? "Waiting for speech…" : "Press Esc, then Start listening."}
          </p>
        )}
        {lines.map((line, i) => (
          <p key={line.id} className={i < lines.length - 2 ? "text-neutral-500" : undefined}>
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

      {cipherMessage && (
        <div className="border-t border-emerald-800 bg-emerald-950/60 px-10 py-4 text-2xl">
          <span className="font-bold text-emerald-400">Cipher: </span>
          {cipherMessage}
        </div>
      )}
    </div>
  );
}
