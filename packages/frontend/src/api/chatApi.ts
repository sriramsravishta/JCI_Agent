import { CitationBlock } from "../types";

interface HistoryEntry {
  role: "user" | "assistant";
  content: string;
}

interface DonePayload {
  sessionId: string;
  citations: CitationBlock[];
  confidence: "high" | "medium" | "low";
}

export async function streamChat(
  message: string,
  sessionId: string | null,
  history: HistoryEntry[],
  onToken: (token: string) => void,
  onDone: (payload: DonePayload) => void
): Promise<void> {
  const body: Record<string, unknown> = {
    message,
    history: history.slice(-10),
  };
  if (sessionId) body.sessionId = sessionId;

  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `Request failed: ${res.status}`);
  }

  const contentType = res.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const json = await res.json();
    if (json.answer) onToken(json.answer);
    onDone({
      sessionId: json.sessionId,
      citations: json.citations || [],
      confidence: json.confidence || "low",
    });
    return;
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;

      const json = JSON.parse(trimmed.slice(6));
      if (json.done) {
        onDone({
          sessionId: json.sessionId,
          citations: json.citations || [],
          confidence: json.confidence || "high",
        });
      } else if (json.token) {
        onToken(json.token);
      }
    }
  }
}
