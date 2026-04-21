import { PageContent } from "./pdfParser";

export interface StructuredBlock {
  text: string;
  standard_id: string;
  chapter: string;
  section: string;
  domain: string;
  page_number: number;
  title: string;
}

const DOMAIN_MAP: Record<string, string> = {
  IPSG: "patient_safety",
  ACC: "access_continuity",
  COP: "care_of_patients",
  ASC: "anesthesia_surgery",
  MMU: "medication_management",
  SQE: "staff_qualifications",
  GLD: "governance",
  PCI: "infection_control",
  FMS: "facility_management",
  QPS: "quality_improvement",
};

const STANDARD_ID_REGEX = /\b(IPSG|ACC|COP|ASC|MMU|SQE|GLD|PCI|FMS|QPS)\.\d+(?:\.\d+)*\b/g;
const SECTION_HEADING_REGEX = /^(\d+\.\d+(?:\.\d+)?)\s+(.+)$/;

function lookupDomain(standardId: string): string {
  const prefix = standardId.split(".")[0];
  return DOMAIN_MAP[prefix] || "";
}

function isChapterHeading(line: string): boolean {
  if (line.length < 5) return false;
  if (line === line.toUpperCase() && /[A-Z]/.test(line)) return true;
  if (/^\d+\.?\s+[A-Z]/.test(line)) return true;
  return false;
}

export function extractStructure(pages: PageContent[]): StructuredBlock[] {
  const blocks: StructuredBlock[] = [];
  let currentChapter = "";
  let currentSection = "";
  let currentStandardId = "";
  let currentDomain = "";
  let currentTitle = "";
  let currentPageNumber = 1;
  let accumulatedText = "";

  function flushBlock(): void {
    const trimmed = accumulatedText.trim();
    if (trimmed.length === 0) return;
    blocks.push({
      text: trimmed,
      standard_id: currentStandardId,
      chapter: currentChapter,
      section: currentSection,
      domain: currentDomain,
      page_number: currentPageNumber,
      title: currentTitle || currentChapter,
    });
    accumulatedText = "";
  }

  for (const page of pages) {
    const lines = page.text.split(/\n/);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const standardMatches = line.match(STANDARD_ID_REGEX);
      if (standardMatches) {
        const newStandardId = standardMatches[0];
        if (newStandardId !== currentStandardId) {
          flushBlock();
          currentStandardId = newStandardId;
          currentDomain = lookupDomain(currentStandardId);
          currentPageNumber = page.pageNumber;
        }
      }

      if (isChapterHeading(line) && !line.match(STANDARD_ID_REGEX)) {
        currentChapter = line;
        currentTitle = line;
      }

      const sectionMatch = line.match(SECTION_HEADING_REGEX);
      if (sectionMatch) {
        currentSection = line;
        currentTitle = sectionMatch[2];
      }

      accumulatedText += line + "\n";
    }
  }

  flushBlock();

  return blocks;
}
