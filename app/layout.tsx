import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Live Listener",
  description: "Real-time room listener → LLM gate → local feed prototype",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      {/* Browser extensions (e.g. Grammarly) add attributes to <body> before
          React loads, which React would otherwise report as a mismatch. */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
