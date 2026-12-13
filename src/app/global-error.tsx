"use client";

/**
 * Last-resort error screen, used when the root layout itself fails (so no
 * translations, theme or fonts are available). Plain HTML in all three
 * languages, with the digest that matches the server log.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f5f8fb", color: "#13233a" }}>
        <main style={{ maxWidth: 480, margin: "15vh auto", padding: "0 20px", textAlign: "center" }}>
          <h1 style={{ fontSize: 28, marginBottom: 8 }}>Something went wrong</h1>
          <p lang="mn" style={{ margin: "4px 0" }}>Алдаа гарлаа</p>
          <p lang="zh" style={{ margin: "4px 0" }}>出了点问题</p>
          <p style={{ color: "#4a5d75", marginTop: 16 }}>Please try again in a moment.</p>
          {error.digest && (
            <p style={{ fontSize: 12, color: "#4a5d75" }}>
              Ref: <code>{error.digest}</code>
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 20, padding: "10px 20px", borderRadius: 999, border: 0, background: "#1d6a96", color: "#fff", fontSize: 15, cursor: "pointer" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
