import { useState } from "react";
import { CitationBlock } from "../types";

interface CitationCardProps extends CitationBlock {
  /** Optional id so inline chips can scroll/highlight to this card */
  cardId?: string;
}

/**
 * Best-effort cleanup of PDF OCR spacing artifacts.
 * e.g. "J oint C ommission" → "Joint Commission"
 * Collapses any single character followed by a space + continuation into one word.
 */
function normaliseSource(raw: string): string {
  return raw
    .replace(/\b([A-Za-z])\s+([a-zA-Z]{2,})/g, "$1$2") // merge split chars
    .replace(/\s{2,}/g, " ")                              // collapse double spaces
    .trim();
}

export function CitationCard({
  cardId,
  standard_id,
  chapter,
  section,
  page_number,
  snippet,
  excerpt,
  document_source,
  relevance_score,
}: CitationCardProps) {
  const [excerptOpen, setExcerptOpen] = useState(false);

  // Resolve display text: prefer snippet over legacy excerpt
  const excerptText = snippet ?? excerpt ?? "";

  // Defensive display caps — guards against oversized data already in the index.
  const EXCERPT_MAX = 700; // ~100 words
  const SECTION_MAX = 80;
  const CHAPTER_MAX = 100;

  const displayChapter =
    chapter && chapter.length > CHAPTER_MAX
      ? chapter.slice(0, CHAPTER_MAX).trimEnd() + "\u2026"
      : chapter;

  const displaySection =
    section && section.length > SECTION_MAX
      ? section.slice(0, SECTION_MAX).trimEnd() + "\u2026"
      : section;

  const displayExcerpt =
    excerptText.length > EXCERPT_MAX
      ? excerptText.slice(0, EXCERPT_MAX).trimEnd() + "\u2026"
      : excerptText;

  // Build clean source attribution line
  const cleanSource = document_source ? normaliseSource(document_source) : "";
  const sourceRef = `${standard_id} · p.${page_number}${cleanSource ? ` · ${cleanSource}` : ""}`;

  // Confidence tier derived from relevance_score
  const isHigh = relevance_score !== undefined && relevance_score > 0.85;
  const isMed =
    relevance_score !== undefined &&
    relevance_score >= 0.75 &&
    relevance_score <= 0.85;

  // Width percentage for the confidence bar
  const barWidth =
    relevance_score !== undefined
      ? `${Math.round(relevance_score * 100)}%`
      : "0%";

  return (
    <div
      id={cardId}
      className="bg-white border border-gray-200 rounded-lg p-4 transition-colors duration-150"
    >
      {/* ── Top row ── */}
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs font-semibold text-[#024CDB] bg-[#E8EFFE] px-2 py-1 rounded-md leading-none shrink-0">
          {standard_id}
        </span>
        <span className="text-xs text-gray-400 ml-auto shrink-0">
          p.{page_number}
        </span>
      </div>

      {/* ── Middle row ── */}
      {displayChapter && (
        <p className="text-sm font-medium text-gray-700 mt-1 leading-snug">
          {displayChapter}
        </p>
      )}
      {displaySection && (
        <p className="text-xs text-gray-500 mt-0.5 leading-snug">
          {displaySection}
        </p>
      )}

      {/* ── Confidence bar ── */}
      {relevance_score !== undefined && (
        <div className="h-1 rounded-full bg-gray-100 mt-2 overflow-hidden">
          <div
            className={`conf-bar-fill h-full rounded-full ${
              isHigh ? "bg-green-500" : isMed ? "bg-gray-400" : "bg-gray-300"
            }`}
            style={{ width: barWidth }}
          />
        </div>
      )}

      {/* ── Excerpt toggle ── */}
      <button
        onClick={() => setExcerptOpen((prev) => !prev)}
        className="mt-2 text-xs text-[#024CDB] cursor-pointer hover:underline focus:outline-none focus:ring-2 focus:ring-[#024CDB] rounded"
        aria-expanded={excerptOpen}
      >
        {excerptOpen ? "Hide excerpt" : "View excerpt"}
      </button>

      {excerptOpen && (
        <div className="mt-2 rounded-lg border border-gray-100 overflow-hidden">

          {/* Paragraph 1 — Extracted text */}
          <div className="bg-gray-50 px-3 py-2.5 border-b border-gray-100">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
              Extracted Text
            </p>
            <blockquote className="border-l-2 border-[#024CDB] pl-2.5 text-xs text-gray-600 leading-relaxed">
              {displayExcerpt || (
                <span className="text-gray-400 italic">No excerpt available.</span>
              )}
            </blockquote>
          </div>

          {/* Paragraph 2 — Source material */}
          <div className="bg-white px-3 py-2.5">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
              Source Material
            </p>
            <p className="text-xs text-gray-500 leading-relaxed font-mono">
              {sourceRef}
            </p>
          </div>

        </div>
      )}
    </div>
  );
}
