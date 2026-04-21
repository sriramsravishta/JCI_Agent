import pdfParse from "pdf-parse";

export interface PageContent {
  pageNumber: number;
  text: string;
  isIndexPage: boolean;
}

interface TextItem {
  str: string;
}

interface TextContent {
  items: TextItem[];
}

interface PageData {
  getTextContent(): Promise<TextContent>;
}

function isIndexOrGlossaryPage(text: string): boolean {
  const commaDigitMatches = text.match(/,\s*\d/g);
  if (commaDigitMatches && commaDigitMatches.length > 15) return true;

  const first100 = text.substring(0, 100);
  if (/Glossary/i.test(first100)) return true;

  const parenDigits = text.match(/\(\d+\)/g) || [];
  const rangeDigits = text.match(/\d+–\d+/g) || [];
  if (parenDigits.length + rangeDigits.length > 20) return true;

  return false;
}

export async function parsePdf(buffer: Buffer): Promise<PageContent[]> {
  const pages: PageContent[] = [];
  let pageNumber = 0;

  const options: { pagerender: (pageData: PageData) => Promise<string> } = {
    pagerender(pageData: PageData) {
      pageNumber++;
      const currentPage = pageNumber;
      return pageData.getTextContent().then((textContent) => {
        const text = textContent.items.map((item) => item.str).join(" ").trim();
        if (text.length > 0) {
          pages.push({
            pageNumber: currentPage,
            text,
            isIndexPage: isIndexOrGlossaryPage(text),
          });
        }
        return text;
      });
    },
  };

  await pdfParse(buffer, options);

  return pages;
}
