import {
  PROVIDER_PRESETS,
  type GlossaryEntry,
  type LayoutBlock,
  type ReaderSettings,
  type TranslationCacheRecord,
} from '@/types';
import {
  buildTranslationCacheKey,
  getCachedTranslationsForPage,
  saveCachedTranslations,
} from '@/lib/storage/db';
import { hashGlossary } from './glossary';
import type { ExplainResponsePayload, TranslateResponseItem } from './providers';

export function getProviderSignature(settings: ReaderSettings): string {
  const preset = PROVIDER_PRESETS[settings.provider];
  const model = settings.models[settings.provider]?.trim() || preset.defaultModel;
  return `${settings.provider}:${model}:v2`;
}

export async function translateBlocksWithCache(params: {
  paperId: string;
  pageNumber: number;
  blocks: LayoutBlock[];
  settings: ReaderSettings;
  glossary: GlossaryEntry[];
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<Map<string, { text: string; fromCache: boolean }>> {
  const {
    paperId,
    pageNumber,
    blocks,
    settings,
    glossary,
    forceRefresh = false,
    signal,
  } = params;

  const translatable = blocks.filter((b) => b.translatable);
  const result = new Map<string, { text: string; fromCache: boolean }>();
  if (translatable.length === 0) return result;

  const providerSignature = getProviderSignature(settings);
  const glossaryHash = hashGlossary(glossary);

  // 1. Check local IndexedDB cache first unless forceRefresh is set
  const cached = forceRefresh
    ? new Map<string, string>()
    : await getCachedTranslationsForPage(
        paperId,
        pageNumber,
        settings.targetLang,
        providerSignature,
        glossaryHash
      );

  const missing: LayoutBlock[] = [];
  for (const block of translatable) {
    const hit = cached.get(block.id);
    if (hit) {
      result.set(block.id, { text: hit, fromCache: true });
    } else {
      missing.push(block);
    }
  }

  if (missing.length === 0) {
    return result;
  }

  // 2. Request translations for uncached blocks via /api/translate
  const preset = PROVIDER_PRESETS[settings.provider];
  const res = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      blocks: missing.map((b) => ({ id: b.id, text: b.text, kind: b.kind })),
      targetLang: settings.targetLang,
      provider: settings.provider,
      apiKey: settings.apiKeys[settings.provider] ?? '',
      model: settings.models[settings.provider] || preset.defaultModel,
      baseUrl: settings.baseUrls[settings.provider] || preset.defaultBaseUrl,
      glossary,
    }),
  });

  const data = (await res.json()) as {
    translations?: TranslateResponseItem[];
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || `翻譯請求失敗 (HTTP ${res.status})`);
  }

  const now = Date.now();
  const toCache: TranslationCacheRecord[] = [];
  for (const item of data.translations ?? []) {
    if (!item.id || !item.translatedText) continue;
    result.set(item.id, { text: item.translatedText, fromCache: false });
    toCache.push({
      cacheKey: buildTranslationCacheKey({
        paperId,
        pageNumber,
        blockId: item.id,
        targetLang: settings.targetLang,
        providerSignature,
        glossaryHash,
      }),
      paperId,
      pageNumber,
      blockId: item.id,
      targetLang: settings.targetLang,
      providerSignature,
      glossaryHash,
      translatedText: item.translatedText,
      createdAt: now,
    });
  }

  if (toCache.length > 0) {
    await saveCachedTranslations(toCache);
  }

  return result;
}

export async function requestAcademicExplain(params: {
  text: string;
  context?: string;
  settings: ReaderSettings;
  glossary: GlossaryEntry[];
  signal?: AbortSignal;
}): Promise<ExplainResponsePayload> {
  const { text, context, settings, glossary, signal } = params;
  const preset = PROVIDER_PRESETS[settings.provider];

  const res = await fetch('/api/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      text,
      context,
      targetLang: settings.targetLang,
      provider: settings.provider,
      apiKey: settings.apiKeys[settings.provider] ?? '',
      model: settings.models[settings.provider] || preset.defaultModel,
      baseUrl: settings.baseUrls[settings.provider] || preset.defaultBaseUrl,
      glossary,
    }),
  });

  const data = (await res.json()) as ExplainResponsePayload & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `解析失敗 (HTTP ${res.status})`);
  }
  return data;
}
