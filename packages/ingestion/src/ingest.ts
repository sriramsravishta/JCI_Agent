import * as path from "path";
import * as dotenv from "dotenv";
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

import { BlobServiceClient } from "@azure/storage-blob";
import { parsePdf } from "./parsers/pdfParser";
import { extractStructure } from "./parsers/structureExtractor";
import { createHierarchicalChunks } from "./chunking/hierarchicalChunker";
import { embedChunks } from "./embedding/embedder";
import { ensureIndex, indexChunks } from "./indexing/searchIndexer";

async function main(): Promise<{ success: boolean; chunkCount: number; errors: string[] }> {
  const blobFlagIndex = process.argv.indexOf("--blob");
  const blobName = blobFlagIndex !== -1 ? process.argv[blobFlagIndex + 1] : undefined;

  if (!blobName) {
    console.error('Usage: ts-node src/ingest.ts --blob "jci-guidelines.pdf"');
    process.exit(1);
  }

  const errors: string[] = [];
  console.log(`\n=== Ingestion Pipeline: ${blobName} ===\n`);

  // 1. Download PDF from Azure Blob Storage
  console.log("[1/6] Downloading PDF from Azure Blob Storage...");
  const blobServiceClient = BlobServiceClient.fromConnectionString(
    process.env.AZURE_STORAGE_CONNECTION_STRING!
  );
  const containerClient = blobServiceClient.getContainerClient(
    process.env.AZURE_STORAGE_CONTAINER || "jci-documents"
  );
  const blobClient = containerClient.getBlobClient(blobName);
  const downloadResponse = await blobClient.download();

  const bufferParts: Buffer[] = [];
  for await (const chunk of downloadResponse.readableStreamBody!) {
    bufferParts.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const pdfBuffer = Buffer.concat(bufferParts);
  console.log(`  Downloaded ${(pdfBuffer.length / 1024 / 1024).toFixed(2)} MB`);

  // 2. Parse PDF
  console.log("[2/6] Parsing PDF...");
  const allPages = await parsePdf(pdfBuffer);
  const indexPages = allPages.filter((p) => p.isIndexPage);
  const pages = allPages.filter((p) => !p.isIndexPage);
  console.log(
    `  Extracted ${allPages.length} pages: ${pages.length} kept, ${indexPages.length} filtered (index/glossary)`
  );
  if (indexPages.length > 0) {
    console.log(
      `  Filtered page numbers: ${indexPages.map((p) => p.pageNumber).join(", ")}`
    );
  }

  // 3. Extract structure
  console.log("[3/6] Extracting document structure...");
  const structuredBlocks = extractStructure(pages);
  console.log(`  Identified ${structuredBlocks.length} structured blocks`);

  // 4. Create hierarchical chunks
  console.log("[4/6] Creating hierarchical chunks...");
  const rawChunks = createHierarchicalChunks(structuredBlocks, blobName, "1.0");
  const parentCount = rawChunks.filter((c) => c.parent_chunk_id === null).length;
  const childCount = rawChunks.length - parentCount;
  console.log(`  Created ${rawChunks.length} chunks (${parentCount} parent, ${childCount} child)`);

  // 5. Generate embeddings
  console.log("[5/6] Generating embeddings...");
  const embeddedChunks = await embedChunks(rawChunks);
  console.log(`  Embedded ${embeddedChunks.length} chunks`);

  // 6. Index into Azure AI Search
  console.log("[6/6] Indexing into Azure AI Search...");
  await ensureIndex();
  await indexChunks(embeddedChunks);
  console.log(`  Indexed ${embeddedChunks.length} chunks`);

  const result = { success: true, chunkCount: embeddedChunks.length, errors };
  console.log("\n=== Ingestion Complete ===");
  console.log(JSON.stringify(result, null, 2));
  return result;
}

main().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});
