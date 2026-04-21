import * as fs from "fs";
import * as path from "path";
import {
  SearchClient,
  SearchIndexClient,
  AzureKeyCredential,
} from "@azure/search-documents";
import { ChunkDocument } from "../../../api/src/types";

const UPSERT_BATCH_SIZE = 100;

export async function ensureIndex(): Promise<void> {
  const endpoint = process.env.AZURE_SEARCH_ENDPOINT!;
  const apiKey = process.env.AZURE_SEARCH_KEY!;
  const indexName = process.env.AZURE_SEARCH_INDEX_NAME || "jci-knowledge-index";

  const indexClient = new SearchIndexClient(
    endpoint,
    new AzureKeyCredential(apiKey)
  );

  try {
    await indexClient.getIndex(indexName);
    console.log(`Index "${indexName}" already exists`);
  } catch {
    const indexDefPath = path.resolve(
      __dirname,
      "../../../../infra/search-index.json"
    );
    const indexDef = JSON.parse(fs.readFileSync(indexDefPath, "utf-8"));
    await indexClient.createIndex(indexDef);
    console.log(`Index "${indexName}" created`);
  }
}

export async function indexChunks(chunks: ChunkDocument[]): Promise<void> {
  const endpoint = process.env.AZURE_SEARCH_ENDPOINT!;
  const apiKey = process.env.AZURE_SEARCH_KEY!;
  const indexName = process.env.AZURE_SEARCH_INDEX_NAME || "jci-knowledge-index";

  const searchClient = new SearchClient<ChunkDocument>(
    endpoint,
    indexName,
    new AzureKeyCredential(apiKey)
  );

  const totalBatches = Math.ceil(chunks.length / UPSERT_BATCH_SIZE);

  for (let i = 0; i < chunks.length; i += UPSERT_BATCH_SIZE) {
    const batch = chunks.slice(i, i + UPSERT_BATCH_SIZE);
    await searchClient.mergeOrUploadDocuments(batch);

    const batchNum = Math.floor(i / UPSERT_BATCH_SIZE) + 1;
    console.log(`Indexed batch ${batchNum}/${totalBatches} (${batch.length} docs)`);
  }
}
