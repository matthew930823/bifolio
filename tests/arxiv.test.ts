import { describe, expect, it } from 'vitest';
import {
  buildArxivMetaUrl,
  buildArxivPdfUrl,
  parseArxivAtomXml,
  parseArxivId,
} from '@/lib/arxiv';

describe('arXiv URL & ID parser (with SSRF defense)', () => {
  it('accepts bare modern and legacy arXiv IDs', () => {
    expect(parseArxivId('2502.14802')).toBe('2502.14802');
    expect(parseArxivId('2502.14802v2')).toBe('2502.14802v2');
    expect(parseArxivId('arXiv:1706.03762v7')).toBe('1706.03762v7');
    expect(parseArxivId('cs/0112017')).toBe('cs/0112017');
    expect(parseArxivId('math.GT/0309136v1')).toBe('math.GT/0309136v1');
  });

  it('extracts canonical IDs from official arxiv.org URLs', () => {
    expect(parseArxivId('https://arxiv.org/abs/2502.14802v2')).toBe('2502.14802v2');
    expect(parseArxivId('https://arxiv.org/pdf/1706.03762.pdf')).toBe('1706.03762');
    expect(parseArxivId('https://arxiv.org/html/2405.14831v1')).toBe('2405.14831v1');
  });

  it('rejects non-arXiv hosts, SSRF attempts, and malformed inputs', () => {
    expect(parseArxivId('')).toBeNull();
    expect(parseArxivId('https://evil.com/pdf/2502.14802.pdf')).toBeNull();
    expect(parseArxivId('http://127.0.0.1:8080/abs/2502.14802')).toBeNull();
    expect(parseArxivId('https://arxiv.org.attacker.io/pdf/2502.14802')).toBeNull();
    expect(parseArxivId('../../../etc/passwd')).toBeNull();
    expect(parseArxivId('not-a-paper-id')).toBeNull();
  });

  it('builds canonical HTTPS URLs for valid IDs', () => {
    expect(buildArxivPdfUrl('2502.14802v2')).toBe('https://arxiv.org/pdf/2502.14802v2.pdf');
    expect(buildArxivMetaUrl('1706.03762')).toBe(
      'https://export.arxiv.org/api/query?id_list=1706.03762'
    );
  });

  it('parses arXiv Atom XML metadata cleanly', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed>
        <entry>
          <title>  From RAG to Memory:
            Non-Parametric Continual Learning &amp; More </title>
          <summary>A summary about LLMs.</summary>
          <published>2025-02-20T18:00:00Z</published>
          <author><name>Bernal Jimenez Gutierrez</name></author>
          <author><name>Yiheng Shu</name></author>
        </entry>
      </feed>`;

    const meta = parseArxivAtomXml(sampleXml, '2502.14802');
    expect(meta.title).toBe('From RAG to Memory: Non-Parametric Continual Learning & More');
    expect(meta.authors).toBe('Bernal Jimenez Gutierrez, Yiheng Shu');
    expect(meta.published).toBe('2025-02-20T18:00:00Z');
  });
});
