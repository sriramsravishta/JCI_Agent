import { v4 as uuidv4 } from "uuid";
import { ChunkDocument } from "../../../api/src/types";
import { StructuredBlock } from "../parsers/structureExtractor";

export type ChunkWithoutEmbedding = Omit<ChunkDocument, "embedding">;

const CHILD_TOKEN_SIZE = 512;
const CHILD_OVERLAP_TOKENS = 128;
const PARENT_TOKEN_SIZE = 1500;
const WORDS_PER_TOKEN = 0.75;

function toWordCount(tokens: number): number {
  return Math.floor(tokens * WORDS_PER_TOKEN);
}

function splitWords(text: string): string[] {
  return text.split(/\s+/).filter((w) => w.length > 0);
}

function joinWords(words: string[], start: number, end: number): string {
  return words.slice(start, end).join(" ");
}

export function createHierarchicalChunks(
  blocks: StructuredBlock[],
  documentSource: string,
  documentVersion: string
): ChunkWithoutEmbedding[] {
  const allChunks: ChunkWithoutEmbedding[] = [];
  let globalChunkIndex = 0;

  const parentWordSize = toWordCount(PARENT_TOKEN_SIZE);
  const childWordSize = toWordCount(CHILD_TOKEN_SIZE);
  const childOverlapWords = toWordCount(CHILD_OVERLAP_TOKENS);
  const childStep = childWordSize - childOverlapWords;

  for (const block of blocks) {
    const words = splitWords(block.text);
    if (words.length === 0) continue;

    let parentStart = 0;

    while (parentStart < words.length) {
      const parentEnd = Math.min(parentStart + parentWordSize, words.length);
      const parentText = joinWords(words, parentStart, parentEnd);
      const parentId = uuidv4();

      allChunks.push({
        id: parentId,
        content: parentText,
        standard_id: block.standard_id,
        chapter: block.chapter,
        section: block.section,
        domain: block.domain,
        page_number: block.page_number,
        document_source: documentSource,
        document_version: documentVersion,
        chunk_index: globalChunkIndex++,
        parent_chunk_id: null,
        title: block.title,
      });

      let childStart = parentStart;
      while (childStart < parentEnd) {
        const childEnd = Math.min(childStart + childWordSize, parentEnd);
        const childText = joinWords(words, childStart, childEnd);

        if (childText.length > 0) {
          allChunks.push({
            id: uuidv4(),
            content: childText,
            standard_id: block.standard_id,
            chapter: block.chapter,
            section: block.section,
            domain: block.domain,
            page_number: block.page_number,
            document_source: documentSource,
            document_version: documentVersion,
            chunk_index: globalChunkIndex++,
            parent_chunk_id: parentId,
            title: block.title,
          });
        }

        childStart += childStep;
        if (childEnd === parentEnd) break;
      }

      parentStart = parentEnd;
    }
  }

  return allChunks;
}
