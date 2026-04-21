import { AzureOpenAI } from "openai";
import {
  SearchClient,
  AzureKeyCredential,
} from "@azure/search-documents";
import { ChunkDocument, RetrievalResult } from "../types";
import { formatCitations, isGlossaryOrBackmatter } from "../utils/citationFormatter";
import { scoreConfidence, ConfidenceLevel } from "../utils/confidenceScorer";

export interface SearchResponse {
  results: RetrievalResult[];
  parentChunks: ChunkDocument[];
  confidence: ConfidenceLevel;
}

const SELECT_FIELDS = [
  "id",
  "content",
  "standard_id",
  "chapter",
  "section",
  "domain",
  "page_number",
  "document_source",
  "document_version",
  "chunk_index",
  "parent_chunk_id",
  "title",
] as const;

function getSearchClient(): SearchClient<ChunkDocument> {
  return new SearchClient<ChunkDocument>(
    process.env.AZURE_SEARCH_ENDPOINT!,
    process.env.AZURE_SEARCH_INDEX_NAME || "jci-knowledge-index",
    new AzureKeyCredential(process.env.AZURE_SEARCH_KEY!)
  );
}

function getOpenAIClient(): AzureOpenAI {
  return new AzureOpenAI({
    apiKey: process.env.AZURE_OPENAI_KEY,
    endpoint: process.env.AZURE_OPENAI_ENDPOINT,
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-08-01-preview",
  });
}

async function embedQuery(query: string): Promise<number[]> {
  const client = getOpenAIClient();
  const response = await client.embeddings.create({
    model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "jci-embeddings",
    input: query,
  });
  return response.data[0].embedding;
}

export async function hybridSearch(query: string): Promise<SearchResponse> {
  const queryVector = await embedQuery(query);
  const searchClient = getSearchClient();

  const searchResults = await searchClient.search(query, {
    vectorSearchOptions: {
      queries: [
        {
          kind: "vector",
          vector: queryVector,
          kNearestNeighborsCount: 5,
          fields: ["embedding"],
        },
      ],
    },
    queryType: "semantic",
    semanticSearchOptions: {
      configurationName: "jci-semantic",
    },
    filter: "parent_chunk_id ne null",
    top: 5,
    select: [...SELECT_FIELDS],
  });

  const results: RetrievalResult[] = [];
  const scores: number[] = [];

  for await (const result of searchResults.results) {
    const score = result.score ?? 0;
    const rerankerScore = result.rerankerScore ?? 0;
    scores.push(rerankerScore);
    results.push({
      chunk: result.document as ChunkDocument,
      score,
      reranker_score: rerankerScore,
      citations: formatCitations([result.document as ChunkDocument]),
    });
  }

  const maxRerankerScore = scores.length > 0 ? Math.max(...scores) : 0;
  if (maxRerankerScore < 1.0) {
    return { results: [], parentChunks: [], confidence: "low" };
  }

  const confidence = scoreConfidence(scores);

  const parentIds = [
    ...new Set(
      results
        .map((r) => r.chunk.parent_chunk_id)
        .filter((id): id is string => id !== null)
    ),
  ];
  const parentChunks: ChunkDocument[] = [];

  if (parentIds.length > 0) {
    const parentFilter = parentIds
      .map((id) => `id eq '${id}'`)
      .join(" or ");
    const parentResults = await searchClient.search("*", {
      filter: parentFilter,
      select: [...SELECT_FIELDS],
      top: parentIds.length,
    });
    for await (const result of parentResults.results) {
      const parent = result.document as ChunkDocument;
      if (isGlossaryOrBackmatter(parent)) {
        const child = results.find(
          (r) => r.chunk.parent_chunk_id === parent.id
        );
        if (child) {
          parentChunks.push(child.chunk);
        }
        continue;
      }
      parentChunks.push(parent);
    }
  }

  return { results, parentChunks, confidence };
}
