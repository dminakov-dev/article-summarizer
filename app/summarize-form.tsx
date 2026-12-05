"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function SummarizeForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      // A platform timeout can return HTML instead of JSON, so parse defensively.
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? `Request failed (HTTP ${res.status}).`);
        return;
      }
      setUrl("");
      router.refresh(); // re-render the server component so the new row appears
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="url">Article URL</label>{" "}
      <input
        id="url"
        name="url"
        type="url"
        required
        placeholder="https://example.com/article"
        size={50}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={loading}
      />{" "}
      <button type="submit" disabled={loading}>
        {loading ? "Summarizing…" : "Summarize"}
      </button>
      {loading && <p aria-live="polite">Fetching the page and asking the model. This can take up to 30 seconds.</p>}
      {error && <p role="alert">Error: {error}</p>}
    </form>
  );
}
