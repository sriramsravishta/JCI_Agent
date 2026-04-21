import { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { AzureOpenAI } from "openai";
import {
  SearchClient,
  AzureKeyCredential,
} from "@azure/search-documents";
import { Pool } from "pg";

interface ServiceCheck {
  service: string;
  status: "ok" | "error";
  latencyMs: number;
  details?: string;
}

async function checkAzureOpenAI(): Promise<ServiceCheck> {
  const start = Date.now();
  try {
    const client = new AzureOpenAI({
      apiKey: process.env.AZURE_OPENAI_KEY,
      endpoint: process.env.AZURE_OPENAI_ENDPOINT,
      apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-08-01-preview",
    });
    const deployment = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || "jci-embeddings";
    const res = await client.embeddings.create({ model: deployment, input: "test" });
    return {
      service: "Azure OpenAI (Embeddings)",
      status: res.data.length > 0 ? "ok" : "error",
      latencyMs: Date.now() - start,
      details: `Deployment: ${deployment}, dimensions: ${res.data[0]?.embedding.length}`,
    };
  } catch (err) {
    return {
      service: "Azure OpenAI (Embeddings)",
      status: "error",
      latencyMs: Date.now() - start,
      details: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkAzureOpenAIChat(): Promise<ServiceCheck> {
  const start = Date.now();
  try {
    const client = new AzureOpenAI({
      apiKey: process.env.AZURE_OPENAI_KEY,
      endpoint: process.env.AZURE_OPENAI_ENDPOINT,
      apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-08-01-preview",
    });
    const deployment = process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || "jci-chat";
    const res = await client.chat.completions.create({
      model: deployment,
      messages: [{ role: "user", content: "Reply with OK" }],
      max_tokens: 5,
    });
    return {
      service: "Azure OpenAI (Chat)",
      status: res.choices.length > 0 ? "ok" : "error",
      latencyMs: Date.now() - start,
      details: `Deployment: ${deployment}, model: ${res.model}`,
    };
  } catch (err) {
    return {
      service: "Azure OpenAI (Chat)",
      status: "error",
      latencyMs: Date.now() - start,
      details: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkAzureSearch(): Promise<ServiceCheck> {
  const start = Date.now();
  try {
    const indexName = process.env.AZURE_SEARCH_INDEX_NAME || "jci-knowledge-index";
    const client = new SearchClient(
      process.env.AZURE_SEARCH_ENDPOINT!,
      indexName,
      new AzureKeyCredential(process.env.AZURE_SEARCH_KEY!)
    );
    const results = await client.search("*", { top: 1 });
    let docCount = 0;
    for await (const _ of results.results) {
      docCount++;
    }
    return {
      service: "Azure AI Search",
      status: "ok",
      latencyMs: Date.now() - start,
      details: `Index: ${indexName}, documents reachable: ${docCount > 0 ? "yes" : "empty index"}`,
    };
  } catch (err) {
    return {
      service: "Azure AI Search",
      status: "error",
      latencyMs: Date.now() - start,
      details: err instanceof Error ? err.message : String(err),
    };
  }
}

async function checkPostgres(): Promise<ServiceCheck> {
  const start = Date.now();
  const pool = new Pool({
    host: process.env.POSTGRES_HOST,
    database: process.env.POSTGRES_DB || "postgres",
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    ssl: process.env.POSTGRES_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 10000,
  });
  try {
    const res = await pool.query("SELECT 1 AS result");
    await pool.end();
    return {
      service: "PostgreSQL",
      status: res.rows[0]?.result === 1 ? "ok" : "error",
      latencyMs: Date.now() - start,
      details: `Host: ${process.env.POSTGRES_HOST}, DB: ${process.env.POSTGRES_DB || "postgres"}`,
    };
  } catch (err) {
    try { await pool.end(); } catch { /* ignore */ }
    return {
      service: "PostgreSQL",
      status: "error",
      latencyMs: Date.now() - start,
      details: err instanceof Error ? err.message : String(err),
    };
  }
}

function checkEnvVars(): ServiceCheck {
  const start = Date.now();
  const required = [
    "AZURE_OPENAI_ENDPOINT",
    "AZURE_OPENAI_KEY",
    "AZURE_OPENAI_EMBEDDING_DEPLOYMENT",
    "AZURE_OPENAI_CHAT_DEPLOYMENT",
    "AZURE_SEARCH_ENDPOINT",
    "AZURE_SEARCH_KEY",
    "AZURE_SEARCH_INDEX_NAME",
  ];
  const optional = [
    "POSTGRES_HOST",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "AZURE_STORAGE_CONNECTION_STRING",
    "AZURE_STORAGE_CONTAINER",
  ];
  const missing = required.filter((v) => !process.env[v]);
  const missingOptional = optional.filter((v) => !process.env[v]);
  return {
    service: "Environment Variables",
    status: missing.length === 0 ? "ok" : "error",
    latencyMs: Date.now() - start,
    details: missing.length > 0
      ? `Missing required: ${missing.join(", ")}`
      : `All required present. Missing optional: ${missingOptional.length > 0 ? missingOptional.join(", ") : "none"}`,
  };
}

export async function healthHandler(
  _request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  const envCheck = checkEnvVars();
  const [openai, chat, search, postgres] = await Promise.allSettled([
    checkAzureOpenAI(),
    checkAzureOpenAIChat(),
    checkAzureSearch(),
    checkPostgres(),
  ]);

  const checks: ServiceCheck[] = [
    envCheck,
    openai.status === "fulfilled" ? openai.value : { service: "Azure OpenAI (Embeddings)", status: "error" as const, latencyMs: 0, details: "Promise rejected" },
    chat.status === "fulfilled" ? chat.value : { service: "Azure OpenAI (Chat)", status: "error" as const, latencyMs: 0, details: "Promise rejected" },
    search.status === "fulfilled" ? search.value : { service: "Azure AI Search", status: "error" as const, latencyMs: 0, details: "Promise rejected" },
    postgres.status === "fulfilled" ? postgres.value : { service: "PostgreSQL", status: "error" as const, latencyMs: 0, details: "Promise rejected" },
  ];

  const allOk = checks.every((c) => c.status === "ok");
  const criticalOk = checks
    .filter((c) => c.service !== "PostgreSQL")
    .every((c) => c.status === "ok");

  return {
    status: allOk ? 200 : criticalOk ? 207 : 503,
    jsonBody: {
      status: allOk ? "healthy" : criticalOk ? "degraded" : "unhealthy",
      timestamp: new Date().toISOString(),
      checks,
      summary: {
        total: checks.length,
        ok: checks.filter((c) => c.status === "ok").length,
        errors: checks.filter((c) => c.status === "error").length,
        note: !allOk && criticalOk
          ? "PostgreSQL is optional — chat works without it via client-side history fallback"
          : undefined,
      },
    },
  };
}
