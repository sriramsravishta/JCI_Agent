import React, { useState, useRef, useCallback } from "react";
import { marked } from "marked";
import { BookOpen, ChevronDown } from "lucide-react";
import { ChatMessage } from "../types";
import { CitationCard } from "./CitationCard";

marked.setOptions({ breaks: true });

// ─── Regex to detect JCI standard patterns like:
//   (MMU.06.00, ME 3)  |  (IPSG.1, ME 2)  |  (ACC.3.1)  |  (FMS.4, ME 1)
const CITATION_PATTERN =
  /\(([A-Z]{2,6}(?:\.\d+){1,3}(?:,\s*ME\s*\d+)?)\)/g;

/**
 * Splits a markdown-rendered HTML string at citation patterns and returns
 * React nodes with inline chips in place of each match.
 */
function renderWithChips(
  htmlContent: string,
  onChipClick: (id: string) => void
) {
  // We operate on the raw text content (before HTML rendering) so chips
  // are created first, then the remaining prose is rendered as HTML.
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  // Reset CITATION_PATTERN before use
  CITATION_PATTERN.lastIndex = 0;

  while ((match = CITATION_PATTERN.exec(htmlContent)) !== null) {
    const before = htmlContent.slice(lastIndex, match.index);

    // Render any prose before this chip as HTML
    if (before) {
      parts.push(
        <span
          key={`prose-${lastIndex}`}
          className="jci-prose"
          dangerouslySetInnerHTML={{
            __html: marked.parse(before) as string,
          }}
        />
      );
    }

    const labelId = match[1];
    const chipKey = `chip-${match.index}`;

    parts.push(
      <button
        key={chipKey}
        id={chipKey}
        onClick={() => onChipClick(labelId)}
        className="inline-flex items-center font-mono text-xs font-semibold bg-[#E8EFFE] text-[#024CDB] px-2 py-0.5 rounded-md cursor-pointer transition-colors duration-150 hover:bg-[#024CDB] hover:text-white focus:outline-none focus:ring-2 focus:ring-[#024CDB] mx-0.5 align-middle"
        title={`Jump to ${labelId}`}
        aria-label={`Citation ${labelId}`}
      >
        {match[0]}
      </button>
    );

    lastIndex = match.index + match[0].length;
  }

  // Remaining prose after the last chip
  if (lastIndex < htmlContent.length) {
    parts.push(
      <span
        key={`prose-${lastIndex}`}
        className="jci-prose"
        dangerouslySetInnerHTML={{
          __html: marked.parse(htmlContent.slice(lastIndex)) as string,
        }}
      />
    );
  }

  return parts;
}

// ─── Confidence badge ─────────────────────────────────────────────────────────

function ConfidenceBadge({
  confidence,
}: {
  confidence: ChatMessage["confidence"];
}) {
  if (confidence === "high") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
        High Confidence
      </span>
    );
  }
  if (confidence === "medium") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 shrink-0" />
        Medium Confidence
      </span>
    );
  }
  return null;
}

// ─── Sources drawer ───────────────────────────────────────────────────────────

function SourcesDrawer({
  citations,
  highlightedId,
}: {
  citations: NonNullable<ChatMessage["citations"]>;
  highlightedId: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-3">
      {/* Header row */}
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center bg-gray-50 border border-gray-200 rounded-lg px-4 py-2 transition-colors duration-150 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-[#024CDB]"
        aria-expanded={open}
      >
        <BookOpen className="w-4 h-4 text-gray-400 shrink-0" />
        <span className="text-sm font-medium text-gray-700 ml-2">Sources</span>
        <span className="ml-2 bg-[#E8EFFE] text-[#024CDB] text-xs font-semibold px-2 py-0.5 rounded-full">
          {citations.length}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-gray-400 ml-auto transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Expanded stack */}
      {open && (
        <div className="space-y-2 mt-2">
          {citations.map((c, i) => {
            const cardId = `citation-${c.standard_id}-${i}`;
            const isHighlighted = highlightedId === c.standard_id;
            return (
              <div
                key={cardId}
                className={isHighlighted ? "chip-highlighted rounded-lg" : ""}
              >
                <CitationCard {...c} cardId={cardId} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Loading state ────────────────────────────────────────────────────────────

export function LoadingBubble() {
  return (
    <div className="flex justify-start mb-4 px-1">
      <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col items-start gap-2 min-w-[160px]">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-gray-400 dot-1" />
          <span className="w-2 h-2 rounded-full bg-gray-400 dot-2" />
          <span className="w-2 h-2 rounded-full bg-gray-400 dot-3" />
        </div>
        <span className="text-xs text-gray-400">Searching JCI standards…</span>
      </div>
    </div>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  "Hand hygiene protocol",
  "Patient consent requirements",
  "Medication administration steps",
];

export function EmptyState({ onSend }: { onSend: (text: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-4 py-16 select-none">
      <BookOpen className="w-8 h-8 text-gray-300" />
      <p className="text-sm text-gray-500 mt-2">Ask about JCI standards</p>

      <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2 mt-4">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            onClick={() => onSend(s)}
            className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 hover:border-[#024CDB] hover:text-[#024CDB] cursor-pointer transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#024CDB]"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Main MessageBubble ───────────────────────────────────────────────────────

export function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";

  // Track which standard_id was clicked from a chip so the drawer can highlight it
  const [highlightedStandardId, setHighlightedStandardId] = useState<
    string | null
  >(null);

  // We need a ref to the drawer so we can open + scroll it
  const drawerRef = useRef<HTMLDivElement>(null);

  const handleChipClick = useCallback(
    (standardId: string) => {
      setHighlightedStandardId(standardId);
      // Give React a tick to apply state, then scroll
      setTimeout(() => {
        drawerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 50);
      // Clear highlight after 2 s
      setTimeout(() => setHighlightedStandardId(null), 2000);
    },
    []
  );

  // ── User bubble ────────────────────────────────────────────────────────────
  if (isUser) {
    return (
      <div className="flex justify-end mb-4 px-1">
        <div className="bg-[#024CDB] text-white rounded-xl px-4 py-3 max-w-[80%] sm:max-w-[70%] text-sm leading-relaxed break-words">
          {message.content}
        </div>
      </div>
    );
  }

  // ── Low confidence — hide message entirely ─────────────────────────────────
  if (message.confidence === "low") {
    return (
      <div className="flex justify-start mb-4 px-1">
        <p className="text-sm text-gray-400 italic">
          No specific JCI standard found for this query.
        </p>
      </div>
    );
  }

  // ── Assistant bubble ───────────────────────────────────────────────────────
  const hasCitations =
    message.citations && message.citations.length > 0;

  return (
    <div className="flex justify-start mb-4 px-1">
      <div className="relative bg-white border border-gray-200 rounded-xl p-4 max-w-[85%] sm:max-w-[75%] w-full">
        {/* Confidence badge — top right */}
        {message.confidence && (
          <div className="absolute top-3 right-3">
            <ConfidenceBadge confidence={message.confidence} />
          </div>
        )}

        {/* Message content */}
        <div
          className={`text-sm text-gray-600 leading-relaxed jci-prose break-words ${
            message.confidence ? "pr-32 sm:pr-36" : ""
          }`}
        >
          {renderWithChips(message.content, handleChipClick)}
        </div>

        {/* Sources drawer */}
        {hasCitations && (
          <div ref={drawerRef}>
            <SourcesDrawer
              citations={message.citations!}
              highlightedId={highlightedStandardId}
            />
          </div>
        )}
      </div>
    </div>
  );
}
