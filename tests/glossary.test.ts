import { describe, expect, it } from 'vitest';
import type { GlossaryEntry } from '@/types';
import {
  buildGlossaryPromptInstructions,
  hashGlossary,
  protectGlossaryTerms,
  restoreGlossaryTerms,
} from '@/lib/translation/glossary';

const SAMPLE_ENTRIES: GlossaryEntry[] = [
  {
    id: '1',
    source: 'Knowledge Graph',
    target: '知識圖譜 (KG)',
    mode: 'translate',
    caseSensitive: false,
    createdAt: 1,
  },
  {
    id: '2',
    source: 'Graph',
    target: '圖結構',
    mode: 'translate',
    caseSensitive: false,
    createdAt: 2,
  },
  {
    id: '3',
    source: 'RAG',
    target: 'RAG',
    mode: 'keep',
    caseSensitive: true,
    createdAt: 3,
  },
];

describe('Glossary protection & hashing', () => {
  it('matches longer multi-word terms before shorter sub-terms and restores cleanly', () => {
    const text = 'Our RAG system builds a Knowledge Graph and queries the Graph efficiently.';
    const { protectedText, replacements } = protectGlossaryTerms(text, SAMPLE_ENTRIES);

    expect(protectedText).not.toContain('Knowledge Graph');
    expect(protectedText).not.toContain('RAG');
    expect(replacements.length).toBe(3);

    // Simulate machine translation mutating spacing around placeholders
    const simulatedMt = protectedText
      .replace('Our', '我們的')
      .replace('BFTRM0X', 'bftrm 0 x')
      .replace('system builds a', '系統建構了一個');

    const restored = restoreGlossaryTerms(simulatedMt, replacements);
    expect(restored).toContain('知識圖譜 (KG)');
    expect(restored).toContain('RAG');
    expect(restored).toContain('圖結構');
  });

  it('respects caseSensitive flag', () => {
    const text = 'We compare ragtime music with RAG pipelines.';
    const { protectedText, replacements } = protectGlossaryTerms(text, SAMPLE_ENTRIES);
    expect(protectedText).toContain('ragtime');
    expect(replacements.map((r) => r.replacement)).toEqual(['RAG']);
  });

  it('produces identical hash regardless of entry ordering and changes when rules change', () => {
    const h1 = hashGlossary(SAMPLE_ENTRIES);
    const h2 = hashGlossary([...SAMPLE_ENTRIES].reverse());
    const h3 = hashGlossary(SAMPLE_ENTRIES.slice(0, 2));

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(hashGlossary([])).toBe('none');
  });

  it('protects URLs and emails intact even when glossary is empty', () => {
    const text = 'Code and data are available at https://github.com/OSU-NLP-Group/HippoRAG.';
    const { protectedText, replacements } = protectGlossaryTerms(text, []);
    expect(protectedText).not.toContain('github.com');
    expect(protectedText).toMatch(/BFURL0X\.$/);

    const simulated = protectedText.replace('Code and data are available at', '程式碼與資料可於以下網址取得：');
    const restored = restoreGlossaryTerms(simulated, replacements);
    expect(restored).toBe('程式碼與資料可於以下網址取得： https://github.com/OSU-NLP-Group/HippoRAG.');
  });

  it('formats clear system prompt instructions for LLMs', () => {
    const prompt = buildGlossaryPromptInstructions(SAMPLE_ENTRIES);
    expect(prompt).toContain('Keep "RAG" untranslated');
    expect(prompt).toContain('Always translate "Knowledge Graph" as "知識圖譜 (KG)"');
  });
});
