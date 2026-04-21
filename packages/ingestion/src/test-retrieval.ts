import * as path from "path";
import * as dotenv from "dotenv";
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

import { AzureOpenAI } from "openai";
import {
  SearchClient,
  AzureKeyCredential,
} from "@azure/search-documents";
import { ChunkDocument } from "../../api/src/types";

const QUERIES = [
  "hand hygiene steps before injection",
  "patient consent documentation requirements",
  "medication administration nurse responsibilities",
  "infection control isolation procedures",
  "surgical timeout checklist items",
];

async function main(): Promise<void> {
  const openai = new AzureOpenAI({
    apiKey: process.env.AZURE_OPENAI_KEY,
    endpoint: process.env.AZURE_OPENAI_ENDPOINT,
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-08-01-preview",
  });

  const deployment =
    process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "jci-embeddings";

  const searchClient = new SearchClient<ChunkDocument>(
    process.env.AZURE_SEARCH_ENDPOINT!,
    process.env.AZURE_SEARCH_INDEX_NAME || "jci-knowledge-index",
    new AzureKeyCredential(process.env.AZURE_SEARCH_KEY!)
  );

  for (const query of QUERIES) {
    console.log(`\n--- Query: "${query}" ---`);

    const embeddingResponse = await openai.embeddings.create({
      model: deployment,
      input: query,
    });
    const queryVector = embeddingResponse.data[0].embedding;

    const searchResults = await searchClient.search(query, {
      vectorSearchOptions: {
        queries: [
          {
            kind: "vector",
            vector: queryVector,
            kNearestNeighborsCount: 3,
            fields: ["embedding"],
          },
        ],
      },
      queryType: "semantic",
      semanticSearchOptions: {
        configurationName: "jci-semantic",
      },
      top: 3,
    });

    let rank = 0;
    for await (const result of searchResults.results) {
      rank++;
      const doc = result.document;
      console.log(`  #${rank}`);
      console.log(`    ID:       ${doc.id}`);
      console.log(`    Standard: ${doc.standard_id}`);
      console.log(`    Score:    ${result.score?.toFixed(4) ?? "N/A"}`);
      console.log(`    Content:  ${doc.content.substring(0, 100)}...`);
    }

    if (rank === 0) {
      console.log("  No results found.");
    }
  }
}

main().catch((err) => {
  console.error("Test retrieval failed:", err);
  process.exit(1);
});
