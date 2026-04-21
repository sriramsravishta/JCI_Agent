export interface CitationBlock {
  standard_id: string;
  chapter?: string;
  section: string;
  page_number: number;
  document_source: string;
  /** Primary field used by the redesigned UI */
  snippet?: string;
  /** Legacy field — maps to snippet if snippet is absent */
  excerpt: string;
  relevance_score?: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: CitationBlock[];
  confidence?: "high" | "medium" | "low";
  timestamp: string;
}

export interface ChatState {
  sessionId: string | null;
  messages: ChatMessage[];
  isLoading: boolean;
  error: string | null;
}

export interface SavedSession {
  id: string;
  title: string;
  updatedAt: string;
}
