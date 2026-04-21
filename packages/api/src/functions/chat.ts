import { Readable } from "stream";
import { randomUUID } from "crypto";
import { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { hybridSearch } from "../services/retrieval";
import { generateResponse } from "../services/generation";
import {
  createSession,
  getSession,
  appendMessage,
} from "../services/sessionStore";
import { ChatMessage, CitationBlock } from "../types";

const NOT_FOUND_MESSAGE =
  "I could not find a specific JCI standard for this query. Please consult your compliance officer.";

interface ChatRequestBody {
  sessionId?: string;
  message: string;
  department?: string;
  userRole?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export async function chatHandler(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as ChatRequestBody;

    if (!body.message) {
      return { status: 400, jsonBody: { error: "message is required" } };
    }

    let sessionId = body.sessionId;
    if (!sessionId) {
      try {
        sessionId = await createSession(body.department, body.userRole);
      } catch (err) {
        context.warn("Session creation failed, using local ID:", err);
        sessionId = randomUUID();
      }
    }

    const userMessage: ChatMessage = {
      role: "user",
      content: body.message,
      citations: [],
      timestamp: new Date().toISOString(),
    };

    try {
      await appendMessage(sessionId, userMessage);
    } catch (err) {
      context.warn("Failed to persist user message:", err);
    }

    const searchResult = await hybridSearch(body.message);

    if (searchResult.confidence === "low") {
      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: NOT_FOUND_MESSAGE,
        citations: [],
        timestamp: new Date().toISOString(),
      };

      try {
        await appendMessage(sessionId, assistantMessage);
      } catch (err) {
        context.warn("Failed to persist assistant message:", err);
      }

      return {
        status: 200,
        jsonBody: {
          sessionId,
          answer: NOT_FOUND_MESSAGE,
          citations: [],
          confidence: "low",
        },
      };
    }

    let history: ChatMessage[] = [];
    try {
      const session = await getSession(sessionId);
      history = session?.messages.slice(0, -1) || [];
    } catch (err) {
      context.warn("Failed to load session history, using client history:", err);
      if (body.history && body.history.length > 0) {
        history = body.history.map((m) => ({
          role: m.role,
          content: m.content,
          citations: [],
          timestamp: new Date().toISOString(),
        }));
      }
    }

    const generator = generateResponse(
      {
        results: searchResult.results,
        parentChunks: searchResult.parentChunks,
      },
      body.message,
      history
    );

    let fullAnswer = "";
    let citations: CitationBlock[] = [];
    const capturedSessionId = sessionId;

    async function* sseStream(): AsyncGenerator<Buffer> {
      for await (const chunk of generator) {
        if (typeof chunk === "string") {
          fullAnswer += chunk;
          yield Buffer.from(
            `data: ${JSON.stringify({ token: chunk })}\n\n`
          );
        } else {
          citations = chunk.citations;
          yield Buffer.from(
            `data: ${JSON.stringify({
              done: true,
              sessionId: capturedSessionId,
              citations: chunk.citations,
              confidence: searchResult.confidence,
            })}\n\n`
          );
        }
      }

      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: fullAnswer,
        citations,
        timestamp: new Date().toISOString(),
      };

      try {
        await appendMessage(capturedSessionId, assistantMessage);
      } catch {
        // Response already streamed to client
      }
    }

    const stream = Readable.from(sseStream());

    return {
      status: 200,
      body: stream,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    };
  } catch (err) {
    context.error("Chat handler error:", err);
    return { status: 500, jsonBody: { error: "Internal server error" } };
  }
}
