export interface ChunkDocument {
  id: string;
  content: string;
  embedding: number[];
  standard_id: string;
  chapter: string;
  section: string;
  domain: string;
  page_number: number;
  document_source: string;
  document_version: string;
  chunk_index: number;
  parent_chunk_id: string | null;
  title: string;
}

export interface CitationBlock {
  standard_id: string;
  section: string;
  page_number: number;
  chapter: string;
  domain: string;
  document_source: string;
  excerpt: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  citations: CitationBlock[];
  timestamp: string;
}

export interface ChatSession {
  id: string;
  department: string;
  user_role: string;
  messages: ChatMessage[];
  created_at: string;
  updated_at: string;
}

export interface RetrievalResult {
  chunk: ChunkDocument;
  score: number;
  reranker_score: number;
  citations: CitationBlock[];
}

export interface ComplianceGap {
  standard_id: string;
  section: string;
  description: string;
  severity: "critical" | "major" | "minor";
  recommendation: string;
}

export interface ComplianceScore {
  id: string;
  session_id: string;
  document_name: string;
  overall_score: number;
  domain_scores: Record<string, number>;
  gaps: ComplianceGap[];
  generated_at: string;
}
