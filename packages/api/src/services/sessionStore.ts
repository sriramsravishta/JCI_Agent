import { Pool } from "pg";
import { v4 as uuidv4 } from "uuid";
import { ChatMessage, ChatSession } from "../types";

const pool = new Pool({
  host: process.env.POSTGRES_HOST,
  database: process.env.POSTGRES_DB || "postgres",
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  ssl:
    process.env.POSTGRES_SSL === "true"
      ? { rejectUnauthorized: false }
      : undefined,
  max: 5,
});

export async function createSession(
  department?: string,
  userRole?: string
): Promise<string> {
  const id = uuidv4();
  await pool.query(
    "INSERT INTO chat_sessions (id, department, user_role) VALUES ($1, $2, $3)",
    [id, department || null, userRole || null]
  );
  return id;
}

export async function getSession(id: string): Promise<ChatSession | null> {
  const result = await pool.query(
    "SELECT id, department, user_role, messages, created_at, updated_at FROM chat_sessions WHERE id = $1",
    [id]
  );
  if (result.rows.length === 0) return null;

  const row = result.rows[0] as {
    id: string;
    department: string | null;
    user_role: string | null;
    messages: ChatMessage[];
    created_at: Date;
    updated_at: Date;
  };

  return {
    id: row.id,
    department: row.department || "",
    user_role: row.user_role || "",
    messages: row.messages,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

export async function appendMessage(
  id: string,
  message: ChatMessage
): Promise<void> {
  await pool.query(
    "UPDATE chat_sessions SET messages = messages || $1::jsonb, updated_at = NOW() WHERE id = $2",
    [JSON.stringify([message]), id]
  );
}
