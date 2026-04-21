import { AzureOpenAI } from "openai";
import { ChunkDocument } from "../../../api/src/types";
import { ChunkWithoutEmbedding } from "../chunking/hierarchicalChunker";

const BATCH_SIZE = 16;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function embedBatchWithRetry(
  client: AzureOpenAI,
  texts: string[],
  deployment: string
): Promise<number[][]> {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await client.embeddings.create({
        model: deployment,
        input: texts,
      });
      return response.data.map((d) => d.embedding);
    } catch (error: unknown) {
      const status =
        error instanceof Object && "status" in error
          ? (error as { status: number }).status
          : 0;

      if (status === 429 && attempt < MAX_RETRIES - 1) {
        const delay = BASE_DELAY_MS * Math.pow(2, attempt);
        console.warn(
          `Rate limited (429). Retrying in ${delay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`
        );
        await sleep(delay);
        continue;
      }
      throw error;
    }
  }
  throw new Error("Embedding failed after all retries");
}

export async function embedChunks(
  chunks: ChunkWithoutEmbedding[]
): Promise<ChunkDocument[]> {
  const client = new AzureOpenAI({
    apiKey: process.env.AZURE_OPENAI_KEY,
    endpoint: process.env.AZURE_OPENAI_ENDPOINT,
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-08-01-preview",
  });
  const deployment =
    process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "jci-embeddings";

  const results: ChunkDocument[] = [];
  const totalBatches = Math.ceil(chunks.length / BATCH_SIZE);

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((c) => c.content);
    const embeddings = await embedBatchWithRetry(client, texts, deployment);

    for (let j = 0; j < batch.length; j++) {
      results.push({ ...batch[j], embedding: embeddings[j] });
    }

    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    console.log(`Embedded batch ${batchNum}/${totalBatches} (${batch.length} chunks)`);
  }

  return results;
}
