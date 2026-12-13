const NEW_STYLE_ARXIV_RE = /^(\d{4}\.\d{4,5})(v\d+)?$/i;
const OLD_STYLE_ARXIV_RE = /^([a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?$/i;

/**
 * Extracts and validates a canonical arXiv paper ID from either:
 * - bare ID: "2411.12345", "2411.12345v2", "cs/0112017"
 * - abs URL: "https://arxiv.org/abs/2411.12345v1"
 * - pdf URL: "https://arxiv.org/pdf/2411.12345.pdf"
 * - arxiv: prefix: "arXiv:2411.12345"
 *
 * Returns null if the input is not a valid arXiv identifier (SSRF defense).
 */
export function parseArxivId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 200) {
    return null;
  }

  let candidate = trimmed;

  if (/^https?:\/\//i.test(candidate)) {
    try {
      const url = new URL(candidate);
      const host = url.hostname.toLowerCase();
      if (host !== 'arxiv.org' && host !== 'www.arxiv.org' && host !== 'export.arxiv.org') {
        return null;
      }
      const pathMatch = url.pathname.match(/^\/(?:abs|pdf|html)\/(.+?)(?:\.pdf)?\/?$/i);
      if (!pathMatch) {
        return null;
      }
      candidate = pathMatch[1];
    } catch {
      return null;
    }
  } else {
    candidate = candidate.replace(/^arxiv:\s*/i, '').replace(/\.pdf$/i, '');
  }

  if (NEW_STYLE_ARXIV_RE.test(candidate) || OLD_STYLE_ARXIV_RE.test(candidate)) {
    return candidate;
  }

  return null;
}

export function buildArxivPdfUrl(arxivId: string): string {
  const validId = parseArxivId(arxivId);
  if (!validId) {
    throw new Error('Invalid arXiv ID');
  }
  return `https://arxiv.org/pdf/${validId}.pdf`;
}

export function buildArxivMetaUrl(arxivId: string): string {
  const validId = parseArxivId(arxivId);
  if (!validId) {
    throw new Error('Invalid arXiv ID');
  }
  return `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(validId)}`;
}

export interface ArxivMetadata {
  id: string;
  title: string;
  authors: string;
  summary: string;
  published: string;
}

export function parseArxivAtomXml(xml: string, fallbackId: string): ArxivMetadata {
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/i);
  const block = entryMatch ? entryMatch[1] : xml;

  const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const summaryMatch = block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);
  const publishedMatch = block.match(/<published[^>]*>([\s\S]*?)<\/published>/i);

  const authorMatches = Array.from(block.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi));
  const authors = authorMatches
    .map((m) => decodeXmlEntities(m[1]).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(', ');

  const cleanTitle = titleMatch
    ? decodeXmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim()
    : `arXiv:${fallbackId}`;

  const cleanSummary = summaryMatch
    ? decodeXmlEntities(summaryMatch[1]).replace(/\s+/g, ' ').trim()
    : '';

  return {
    id: fallbackId,
    title: cleanTitle,
    authors: authors || 'arXiv Preprint',
    summary: cleanSummary,
    published: publishedMatch ? publishedMatch[1].trim() : '',
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
