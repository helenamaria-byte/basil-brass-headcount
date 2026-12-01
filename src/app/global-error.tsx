"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#0b1711", color: "#f3eee2", fontFamily: "system-ui, sans-serif", padding: 40 }}>
        <h1>Something went wrong</h1>
        <p>The desk keeps running in the background. Please reload the page.</p>
        <button type="button" onClick={() => reset()} style={{ padding: "10px 18px", borderRadius: 999, border: 0, background: "#e0b867", color: "#1b1406", fontWeight: 600 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
