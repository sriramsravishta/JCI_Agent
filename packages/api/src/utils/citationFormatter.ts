import { ChunkDocument, CitationBlock } from "../types";

const GLOSSARY_PATTERN = /glossary/i;
const GLD_DEEP_PATTERN = /^GLD\.\d+\.\d+$/;

export function isGlossaryOrBackmatter(chunk: ChunkDocument): boolean {
  if (GLOSSARY_PATTERN.test(chunk.chapter)) return true;
  if (GLD_DEEP_PATTERN.test(chunk.standard_id) && chunk.page_number > 400) return true;
  return false;
}

function extractExcerpt(content: string, maxChars = 700): string {
  const sentences = content.match(/[^.!?]+[.!?]+/g) ?? [];
  let result = "";
  for (const sentence of sentences) {
    if (result.length + sentence.length > maxChars) break;
    result += sentence;
  }
  return result.trim() || content.substring(0, maxChars).trim();
}

function truncate(value: string | undefined, max: number): string {
  if (!value) return "";
  return value.length > max ? value.slice(0, max).trimEnd() + "\u2026" : value;
}

export function formatCitations(chunks: ChunkDocument[]): CitationBlock[] {
  const seen = new Set<string>();
  const citations: CitationBlock[] = [];

  for (const chunk of chunks.filter((c) => !isGlossaryOrBackmatter(c))) {
    const key = `${chunk.standard_id}:${chunk.section}:${chunk.page_number}`;
    if (seen.has(key)) continue;
    seen.add(key);

    citations.push({
      standard_id: chunk.standard_id,
      chapter: truncate(chunk.chapter, 100),
      section: truncate(chunk.section, 80),
      page_number: chunk.page_number,
      domain: chunk.domain,
      document_source: chunk.document_source,
      excerpt: extractExcerpt(chunk.content),
    });
  }

  return citations;
}
