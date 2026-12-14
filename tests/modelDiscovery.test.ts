import { describe, expect, it } from 'vitest';
import { filterAndSortDiscoveredModels } from '@/lib/translation/modelDiscovery';

describe('Live model discovery filtering & sorting', () => {
  it('strips Gemini models/ prefix, drops non-text models, and sorts newest generation first', () => {
    const result = filterAndSortDiscoveredModels('gemini', [
      { id: 'models/gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'models/text-embedding-004', label: 'Embedding' },
      { id: 'models/gemini-3.8-live', label: 'Live Audio' },
      { id: 'models/gemini-4-carbon', label: 'Gemini 4 Carbon' },
      { id: 'models/gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
      { id: 'models/imagen-3.0-generate-002', label: 'Imagen' },
      { id: 'models/gemini-4-neon', label: 'Gemini 4 Neon' },
    ]);

    expect(result.map((m) => m.id)).toEqual([
      'gemini-4-carbon',
      'gemini-4-neon',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ]);
  });

  it('filters out non-chat OpenAI models and sorts newest created timestamp first', () => {
    const result = filterAndSortDiscoveredModels('openai', [
      { id: 'text-embedding-3-large', created: 1700000000 },
      { id: 'whisper-1', created: 1700000000 },
      { id: 'gpt-4.1-mini', created: 1744000000 },
      { id: 'gpt-6-luna', created: 1780000000 },
      { id: 'gpt-6.3-astra', created: 1795000000 },
      { id: 'gpt-image-1', created: 1796000000 },
      { id: 'tts-1', created: 1700000000 },
    ]);

    expect(result.map((m) => m.id)).toEqual([
      'gpt-6.3-astra',
      'gpt-6-luna',
      'gpt-4.1-mini',
    ]);
  });

  it('keeps Anthropic models deduplicated in official order and preserves Ollama tags', () => {
    const claude = filterAndSortDiscoveredModels('anthropic', [
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
      { id: 'claude-opus-5-5', label: 'Duplicate' },
    ]);
    expect(claude.map((m) => m.id)).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5']);

    const ollama = filterAndSortDiscoveredModels('ollama', [
      { id: 'qwen3:8b', label: '5.2 GB' },
      { id: 'nomic-embed-text:latest', label: '0.3 GB' },
    ]);
    expect(ollama.map((m) => m.id)).toEqual(['qwen3:8b', 'nomic-embed-text:latest']);
  });
});
