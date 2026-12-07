"use client";

import "./globals.css";

/** Shown when the root layout itself fails, so it brings its own document. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <title>Something went wrong · ToLet Dhaka</title>
        <h1 className="text-2xl font-semibold">Something went wrong</h1>
        <p className="mt-2 max-w-md text-[15px] text-ink-500">ToLet Dhaka could not load. Please try again in a moment.</p>
        <button onClick={reset} className="mt-6 h-10 rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800">
          Try again
        </button>
      </body>
    </html>
  );
}
