"use client";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className="dark">
      <body style={{ fontFamily: "system-ui", background: "#16171d", color: "#f4f5f7", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0 }}>
        <div style={{ textAlign: "center", maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 20 }}>Life OS hit an unexpected error</h1>
          <p style={{ opacity: 0.7, fontSize: 14 }}>{error.digest ? `Reference: ${error.digest}` : "Please try again."}</p>
          <button onClick={reset} style={{ marginTop: 16, padding: "8px 16px", borderRadius: 8, border: 0, background: "#5eead4", color: "#0b2b26", fontWeight: 600 }}>
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
