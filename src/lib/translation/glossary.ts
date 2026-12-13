import type { GlossaryEntry } from '@/types';

export interface ProtectedTextResult {
  protectedText: string;
  replacements: Array<{ token: string; replacement: string }>;
}

export const STARTER_AI_GLOSSARY: Array<Omit<GlossaryEntry, 'id' | 'createdAt'>> = [
  { source: 'RAG', target: 'RAG', mode: 'keep', caseSensitive: true, note: 'Retrieval-Augmented Generation' },
  { source: 'LLM', target: 'LLM', mode: 'keep', caseSensitive: true, note: 'Large Language Model' },
  { source: 'LLMs', target: 'LLMs', mode: 'keep', caseSensitive: true, note: 'Large Language Models' },
  { source: 'Transformer', target: 'Transformer', mode: 'keep', caseSensitive: false },
  { source: 'KV Cache', target: 'KV Cache', mode: 'keep', caseSensitive: false },
  { source: 'Fine-tuning', target: '微調 (Fine-tuning)', mode: 'translate', caseSensitive: false },
  { source: 'Zero-shot', target: '零樣本 (Zero-shot)', mode: 'translate', caseSensitive: false },
  { source: 'Embedding', target: '嵌入向量 (Embedding)', mode: 'translate', caseSensitive: false },
  { source: 'Benchmark', target: '基準測試', mode: 'translate', caseSensitive: false },
  { source: 'Token', target: 'Token', mode: 'keep', caseSensitive: false },
];

/**
 * Computes a stable short fingerprint for the active glossary ruleset,
 * used as part of the local translation cache key.
 */
export function hashGlossary(entries: GlossaryEntry[]): string {
  if (!entries || entries.length === 0) return 'none';
  const normalized = [...entries]
    .map((e) => `${e.source}|${e.target}|${e.mode}|${e.caseSensitive ? '1' : '0'}`)
    .sort()
    .join(';');

  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Replaces URLs, emails, and glossary terms with translator-safe placeholders before
 * calling machine-translation engines, guaranteeing intact URLs and exact term preservation.
 */
export function protectGlossaryTerms(
  text: string,
  entries: GlossaryEntry[]
): ProtectedTextResult {
  if (!text) {
    return { protectedText: text, replacements: [] };
  }

  let working = text;
  const replacements: Array<{ token: string; replacement: string }> = [];

  // 1. Always protect URLs and email addresses first so MT never breaks or splits on ".com/"
  const urlOrEmailRe = /(?:https?:\/\/[^\s<>()]+|www\.[^\s<>()]+|\b[\w.+-]+@[\w-]+\.[\w.-]+\b)/gi;
  working = working.replace(urlOrEmailRe, (rawMatch) => {
    // Keep sentence-ending punctuation outside the protected URL token
    const trailingPunctMatch = rawMatch.match(/[.,;:!?)\]]+$/);
    const trailingPunct = trailingPunctMatch ? trailingPunctMatch[0] : '';
    const cleanUrl = trailingPunct ? rawMatch.slice(0, -trailingPunct.length) : rawMatch;
    if (!cleanUrl) return rawMatch;

    const token = `BFURL${replacements.length}X`;
    replacements.push({ token, replacement: cleanUrl });
    return `${token}${trailingPunct}`;
  });

  if (!entries || entries.length === 0) {
    return { protectedText: working, replacements };
  }

  // 2. Sort longest glossary source first so "Knowledge Graph" matches before "Graph"
  const sorted = [...entries]
    .filter((e) => e.source.trim().length > 0)
    .sort((a, b) => b.source.length - a.source.length);

  for (const entry of sorted) {
    const escaped = escapeRegExp(entry.source.trim());
    const needsWordBoundary = /^[a-zA-Z0-9]/.test(entry.source.trim()) && /[a-zA-Z0-9]$/.test(entry.source.trim());
    const pattern = needsWordBoundary ? `\\b${escaped}\\b` : escaped;
    const flags = entry.caseSensitive ? 'g' : 'gi';
    const regex = new RegExp(pattern, flags);

    if (!regex.test(working)) continue;

    const token = `BFTRM${replacements.length}X`;
    const replacement = entry.mode === 'keep' ? entry.source.trim() : (entry.target.trim() || entry.source.trim());
    replacements.push({ token, replacement });
    working = working.replace(regex, token);
  }

  return { protectedText: working, replacements };
}

/**
 * Restores glossary placeholders back to their configured target/original terms.
 */
export function restoreGlossaryTerms(
  translatedText: string,
  replacements: Array<{ token: string; replacement: string }>
): string {
  if (!replacements.length || !translatedText) return translatedText;

  let output = translatedText;
  for (const { token, replacement } of replacements) {
    // Allow optional spaces or lowercase mutations occasionally introduced by MT engines
    const flexible = new RegExp(token.split('').join('\\s*'), 'gi');
    output = output.replace(flexible, replacement);
  }
  return output;
}

/**
 * Formats glossary rules for LLM system instructions.
 */
export function buildGlossaryPromptInstructions(entries: GlossaryEntry[]): string {
  const valid = entries.filter((e) => e.source.trim().length > 0);
  if (valid.length === 0) return '';

  const lines = valid.map((e) => {
    if (e.mode === 'keep') {
      return `- Keep "${e.source.trim()}" untranslated in its original form.`;
    }
    return `- Always translate "${e.source.trim()}" as "${e.target.trim() || e.source.trim()}".`;
  });

  return `\nMandatory Terminology Glossary (follow strictly):\n${lines.join('\n')}\n`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
