import { AzureOpenAI } from "openai";
import { ChatMessage, CitationBlock, ChunkDocument, RetrievalResult } from "../types";
import { JCI_SYSTEM_PROMPT } from "../prompts/systemPrompt";
import { formatCitations } from "../utils/citationFormatter";

export interface GenerationContext {
  results: RetrievalResult[];
  parentChunks: ChunkDocument[];
}

function buildRetrievedContext(
  results: RetrievalResult[],
  parentChunks: ChunkDocument[]
): string {
  const parentMap = new Map(parentChunks.map((p) => [p.id, p]));
  const sections: string[] = [];

  for (const result of results) {
    const parent = result.chunk.parent_chunk_id
      ? parentMap.get(result.chunk.parent_chunk_id)
      : null;
    const content = parent ? parent.content : result.chunk.content;

    sections.push(
      `[Standard: ${result.chunk.standard_id} | Section: ${result.chunk.section} | Page: ${result.chunk.page_number}]\n${content}`
    );
  }

  return sections.join("\n\n---\n\n");
}

export async function* generateResponse(
  context: GenerationContext,
  query: string,
  history: ChatMessage[]
): AsyncGenerator<string | { citations: CitationBlock[] }> {
  const client = new AzureOpenAI({
    apiKey: process.env.AZURE_OPENAI_KEY,
    endpoint: process.env.AZURE_OPENAI_ENDPOINT,
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-08-01-preview",
  });

  const retrievedContext = buildRetrievedContext(
    context.results,
    context.parentChunks
  );
  const systemContent = JCI_SYSTEM_PROMPT.replace(
    "{{retrieved_context}}",
    retrievedContext
  );

  const recentHistory = history.slice(-6);
  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: systemContent },
    ...recentHistory.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
    { role: "user", content: query },
  ];

  const stream = await client.chat.completions.create({
    model: process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || "jci-chat",
    messages,
    stream: true,
    temperature: 0.2,
    max_tokens: 2048,
  });

  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content;
    if (content) {
      yield content;
    }
  }

  // Use parent chunk content for excerpt extraction — child chunks often contain
  // only PDF citation metadata; parent chunks hold the actual JCI standard prose.
  // Metadata fields (standard_id, section, chapter, page_number) come from the
  // child chunk so citation identity is preserved.
  const parentMap = new Map(context.parentChunks.map((p) => [p.id, p]));
  const chunksForCitations = context.results.map((r) => {
    if (r.chunk.parent_chunk_id) {
      const parent = parentMap.get(r.chunk.parent_chunk_id);
      if (parent) {
        return { ...r.chunk, content: parent.content };
      }
    }
    return r.chunk;
  });
  yield { citations: formatCitations(chunksForCitations) };
}
