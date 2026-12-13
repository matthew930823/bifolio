import { describe, expect, it } from 'vitest';
import {
  extractJsonObject,
  parseBatchJsonTranslations,
} from '@/lib/translation/providers';

describe('Translation provider JSON extraction & batch alignment', () => {
  it('extracts JSON wrapped in markdown code fences or prose', () => {
    const fenced = 'Here is the translation:\n```json\n{"translations":[{"id":"b1","text":"你好"}]}\n```';
    const obj = extractJsonObject(fenced);
    expect(obj).toEqual({ translations: [{ id: 'b1', text: '你好' }] });
  });

  it('maps batch translations by ID and falls back safely if an ID is missing', () => {
    const expected = [
      { id: 'p1-b1', text: 'First block' },
      { id: 'p1-b2', text: 'Second block' },
      { id: 'p1-b3', text: 'Third block' },
    ];
    const raw = JSON.stringify({
      translations: [
        { id: 'p1-b2', text: '第二段' },
        { id: 'p1-b1', text: '第一段' },
      ],
    });

    const parsed = parseBatchJsonTranslations(raw, expected);
    expect(parsed).toEqual([
      { id: 'p1-b1', translatedText: '第一段' },
      { id: 'p1-b2', translatedText: '第二段' },
      { id: 'p1-b3', translatedText: 'Third block' },
    ]);
  });
});
