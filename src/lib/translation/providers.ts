import * as OpenCC from 'opencc-js/cn2t';
import {
  PROVIDER_PRESETS,
  TARGET_LANGUAGES,
  type GlossaryEntry,
  type TargetLanguage,
  type TranslationProviderId,
} from '@/types';
import {
  buildGlossaryPromptInstructions,
  protectGlossaryTerms,
  restoreGlossaryTerms,
} from './glossary';

export interface TranslateBlockInput {
  id: string;
  text: string;
  kind?: string;
}

export interface TranslateRequestPayload {
  blocks: TranslateBlockInput[];
  targetLang: TargetLanguage;
  provider: TranslationProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  glossary?: GlossaryEntry[];
}

export interface TranslateResponseItem {
  id: string;
  translatedText: string;
}

export interface ExplainRequestPayload {
  text: string;
  context?: string;
  targetLang: TargetLanguage;
  provider: TranslationProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  glossary?: GlossaryEntry[];
}

export interface ExplainResponsePayload {
  translation: string;
  explanation: string;
  keyTerms: Array<{ term: string; meaning: string }>;
  usedLlm: boolean;
}

function getLanguageOption(code: TargetLanguage) {
  return TARGET_LANGUAGES.find((l) => l.code === code) ?? TARGET_LANGUAGES[0];
}

function resolveApiKey(provider: TranslationProviderId, clientKey?: string): string {
  const trimmed = clientKey?.trim();
  if (trimmed) return trimmed;

  // Optional server environment fallbacks
  switch (provider) {
    case 'openai':
      return process.env.OPENAI_API_KEY ?? '';
    case 'gemini':
      return process.env.GEMINI_API_KEY ?? '';
    case 'anthropic':
      return process.env.ANTHROPIC_API_KEY ?? '';
    case 'deepseek':
      return process.env.DEEPSEEK_API_KEY ?? '';
    default:
      return '';
  }
}

export async function executeBatchTranslation(
  payload: TranslateRequestPayload
): Promise<TranslateResponseItem[]> {
  const { blocks, targetLang, provider, glossary = [] } = payload;
  if (!blocks || blocks.length === 0) return [];

  if (provider === 'free') {
    return translateWithFreeEngine(blocks, targetLang, glossary);
  }

  const preset = PROVIDER_PRESETS[provider];
  const apiKey = resolveApiKey(provider, payload.apiKey);
  const model = payload.model?.trim() || preset.defaultModel;
  const baseUrl =
    payload.baseUrl?.trim() ||
    (provider === 'ollama' ? process.env.OLLAMA_BASE_URL || preset.defaultBaseUrl : preset.defaultBaseUrl);

  if (preset.requiresKey && !apiKey) {
    throw new Error(`尚未設定 ${preset.name} 的 API Key，請於「翻譯設定」中填入，或切換至「免費引擎」。`);
  }

  const systemPrompt = buildAcademicSystemPrompt(targetLang, glossary);

  // Chunk into batches of up to 8 blocks / 4500 chars so LLMs keep strict JSON alignment
  const chunks = chunkBlocks(blocks, 8, 4500);
  const results: TranslateResponseItem[] = [];

  for (const chunk of chunks) {
    const userPrompt = JSON.stringify(
      {
        blocks: chunk.map((b) => ({ id: b.id, kind: b.kind ?? 'paragraph', text: b.text })),
      },
      null,
      2
    );

    let rawContent = '';
    if (provider === 'gemini') {
      rawContent = await callGeminiJson({ apiKey, model, systemPrompt, userPrompt });
    } else if (provider === 'anthropic') {
      rawContent = await callAnthropicJson({ apiKey, model, systemPrompt, userPrompt });
    } else {
      rawContent = await callOpenAiCompatibleJson({
        apiKey,
        model,
        baseUrl,
        systemPrompt,
        userPrompt,
      });
    }

    const parsed = parseBatchJsonTranslations(rawContent, chunk);
    results.push(...parsed);
  }

  return results;
}

export async function executeAcademicExplain(
  payload: ExplainRequestPayload
): Promise<ExplainResponsePayload> {
  const { text, context, targetLang, provider, glossary = [] } = payload;
  const lang = getLanguageOption(targetLang);

  if (provider === 'free') {
    const [translated] = await translateWithFreeEngine(
      [{ id: 'sel', text }],
      targetLang,
      glossary
    );
    const matchedGlossary = glossary
      .filter((g) => text.toLowerCase().includes(g.source.toLowerCase()))
      .map((g) => ({
        term: g.source,
        meaning: g.note || (g.mode === 'keep' ? '術語庫鎖定保留原文' : g.target),
      }));

    return {
      translation: translated?.translatedText ?? text,
      explanation:
        '目前使用「免費翻譯引擎」，已為您完成即時翻譯。若想取得針對論文上下文的白話概念解析與術語拆解，可於右上角「翻譯設定」填入 Gemini / OpenAI / DeepSeek 或本機 Ollama。',
      keyTerms: matchedGlossary,
      usedLlm: false,
    };
  }

  const preset = PROVIDER_PRESETS[provider];
  const apiKey = resolveApiKey(provider, payload.apiKey);
  const model = payload.model?.trim() || preset.defaultModel;
  const baseUrl =
    payload.baseUrl?.trim() ||
    (provider === 'ollama' ? process.env.OLLAMA_BASE_URL || preset.defaultBaseUrl : preset.defaultBaseUrl);

  if (preset.requiresKey && !apiKey) {
    throw new Error(`請先設定 ${preset.name} API Key，或切換回免費引擎。`);
  }

  const systemPrompt = `You are a brilliant academic research mentor.
Given an excerpt selected by a reader from a research paper (and optional surrounding context), respond ONLY with valid JSON matching this schema:
{
  "translation": "Accurate, natural ${lang.label} (${lang.nativeName}) translation of the selected excerpt.",
  "explanation": "Concise, clear plain-language explanation in ${lang.label} (${lang.nativeName}) of what this means technically and why it matters in the paper (2-4 sentences).",
  "keyTerms": [{"term": "Original term", "meaning": "Brief explanation in ${lang.nativeName}"}]
}${buildGlossaryPromptInstructions(glossary)}`;

  const userPrompt = context
    ? `Selected excerpt:\n"${text}"\n\nSurrounding context:\n"${context.slice(0, 1200)}"`
    : `Selected excerpt:\n"${text}"`;

  let raw = '';
  if (provider === 'gemini') {
    raw = await callGeminiJson({ apiKey, model, systemPrompt, userPrompt });
  } else if (provider === 'anthropic') {
    raw = await callAnthropicJson({ apiKey, model, systemPrompt, userPrompt });
  } else {
    raw = await callOpenAiCompatibleJson({
      apiKey,
      model,
      baseUrl,
      systemPrompt,
      userPrompt,
    });
  }

  const json = extractJsonObject(raw);
  return {
    translation: typeof json?.translation === 'string' ? json.translation : text,
    explanation: typeof json?.explanation === 'string' ? json.explanation : raw.trim(),
    keyTerms: Array.isArray(json?.keyTerms)
      ? json.keyTerms
          .filter(
            (item: unknown): item is { term: string; meaning: string } =>
              Boolean(item) &&
              typeof (item as Record<string, unknown>).term === 'string' &&
              typeof (item as Record<string, unknown>).meaning === 'string'
          )
          .slice(0, 5)
      : [],
    usedLlm: true,
  };
}

// ---------------------------------------------------------------------------
// Built-in Free Engine (Google Translate GTX + MyMemory Resilient Fallback)
// ---------------------------------------------------------------------------

const STANDARD_ACADEMIC_HEADINGS: Record<string, { 'zh-TW': string; 'zh-CN': string }> = {
  abstract: { 'zh-TW': '摘要', 'zh-CN': '摘要' },
  introduction: { 'zh-TW': '緒論', 'zh-CN': '引言' },
  'related work': { 'zh-TW': '相關研究', 'zh-CN': '相关工作' },
  background: { 'zh-TW': '研究背景', 'zh-CN': '研究背景' },
  methodology: { 'zh-TW': '研究方法', 'zh-CN': '研究方法' },
  method: { 'zh-TW': '方法', 'zh-CN': '方法' },
  experiments: { 'zh-TW': '實驗', 'zh-CN': '实验' },
  'experimental setup': { 'zh-TW': '實驗設定', 'zh-CN': '实验设置' },
  evaluation: { 'zh-TW': '評估', 'zh-CN': '评估' },
  results: { 'zh-TW': '實驗結果', 'zh-CN': '实验结果' },
  discussion: { 'zh-TW': '討論', 'zh-CN': '讨论' },
  limitations: { 'zh-TW': '研究限制', 'zh-CN': '局限性' },
  conclusion: { 'zh-TW': '結論', 'zh-CN': '结论' },
  conclusions: { 'zh-TW': '結論', 'zh-CN': '结论' },
  acknowledgments: { 'zh-TW': '致謝', 'zh-CN': '致谢' },
  acknowledgements: { 'zh-TW': '致謝', 'zh-CN': '致谢' },
  references: { 'zh-TW': '參考文獻', 'zh-CN': '参考文献' },
  appendix: { 'zh-TW': '附錄', 'zh-CN': '附录' },
};

function matchStandardAcademicHeading(
  text: string,
  targetLang: TargetLanguage
): string | null {
  if (targetLang !== 'zh-TW' && targetLang !== 'zh-CN') return null;
  const trimmed = text.trim();
  // Match optional section prefix like "1. Introduction" or "2. Related Work" or bare "Abstract"
  const m = trimmed.match(/^((?:\d+(?:\.\d+)*\.?|[A-Z]\.)\s+)?([a-zA-Z][a-zA-Z\s]{2,28})$/);
  if (!m) return null;
  const prefix = m[1] ?? '';
  const key = m[2].trim().toLowerCase();
  const mapped = STANDARD_ACADEMIC_HEADINGS[key];
  if (!mapped) return null;
  return `${prefix}${mapped[targetLang]}`;
}

let googleRateLimitedUntil = 0;
let myMemoryRateLimitedUntil = 0;
let cachedCnToTwConverter: ((input: string) => string) | null = null;

function convertSimplifiedToTaiwanTraditional(text: string): string {
  if (!cachedCnToTwConverter) {
    cachedCnToTwConverter = OpenCC.Converter({ from: 'cn', to: 'twp' });
  }
  return cachedCnToTwConverter(text);
}

const WIKIMEDIA_LANG_MAP: Record<TargetLanguage, string> = {
  'zh-TW': 'zh',
  'zh-CN': 'zh',
  ja: 'ja',
  ko: 'ko',
  en: 'en',
  es: 'es',
  fr: 'fr',
  de: 'de',
};

/**
 * Splits long text into sentence-aligned chunks <= maxChars without breaking
 * words or glossary placeholder tokens (e.g. BFTRM0X).
 */
export function splitIntoSentenceChunks(text: string, maxChars: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.match(/[^.!?。！？;]+(?:[.!?。！？;]+["')\]\d]*|$)/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';

  const pushOversized = (segment: string) => {
    const words = segment.trim().split(/\s+/);
    let buf = '';
    for (const w of words) {
      if (!buf) {
        buf = w;
      } else if (buf.length + 1 + w.length <= maxChars) {
        buf += ' ' + w;
      } else {
        chunks.push(buf);
        buf = w;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushOversized(sentence);
      continue;
    }

    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maxChars) {
      current += ' ' + sentence;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [clean];
}

async function translateWithFreeEngine(
  blocks: TranslateBlockInput[],
  targetLang: TargetLanguage,
  glossary: GlossaryEntry[]
): Promise<TranslateResponseItem[]> {
  const lang = getLanguageOption(targetLang);
  const results: TranslateResponseItem[] = new Array(blocks.length);

  interface PendingWorkItem {
    index: number;
    block: TranslateBlockInput;
    protectedText: string;
    replacements: Array<{ token: string; replacement: string }>;
  }

  const pending: PendingWorkItem[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const canonicalHeading =
      block.kind === 'heading' ? matchStandardAcademicHeading(block.text, targetLang) : null;
    if (canonicalHeading) {
      results[i] = { id: block.id, translatedText: canonicalHeading };
      continue;
    }
    const { protectedText, replacements } = protectGlossaryTerms(block.text, glossary);
    pending.push({ index: i, block, protectedText, replacements });
  }

  if (pending.length === 0) return results;

  // Tier 1: Page-batched Google GTX (combines blocks into 1-2 requests per page to avoid 429)
  const remaining: PendingWorkItem[] = [];
  if (Date.now() >= googleRateLimitedUntil) {
    const batches = packForBatch(pending, 2800, 8);
    for (const batch of batches) {
      if (Date.now() < googleRateLimitedUntil) {
        remaining.push(...batch);
        continue;
      }
      try {
        const translatedList = await callGoogleGtxBatch(
          batch.map((item) => item.protectedText),
          lang.googleCode
        );
        for (let k = 0; k < batch.length; k++) {
          const item = batch[k];
          const restored = restoreGlossaryTerms(translatedList[k], item.replacements);
          results[item.index] = {
            id: item.block.id,
            translatedText: postProcessAcademicText(restored, targetLang),
          };
        }
      } catch {
        remaining.push(...batch);
      }
    }
  } else {
    remaining.push(...pending);
  }

  if (remaining.length === 0) return results;

  // Tier 2 (Primary Resilient Fallback): Wikimedia MinT Open NMT (cxserver -> wmcloud + OpenCC cn->twp)
  // Tier 3 (Last-Resort Fallback): Sentence-chunked MyMemory
  const concurrency = 2;
  let cursor = 0;

  async function worker() {
    while (cursor < remaining.length) {
      const item = remaining[cursor++];
      let translated = '';

      try {
        translated = await callWikimediaMinT(item.protectedText, targetLang);
      } catch (mintErr) {
        if (Date.now() >= myMemoryRateLimitedUntil) {
          translated = await callMyMemoryChunked(item.protectedText, lang.googleCode);
        } else {
          throw mintErr;
        }
      }

      const restored = restoreGlossaryTerms(translated, item.replacements);
      results[item.index] = {
        id: item.block.id,
        translatedText: postProcessAcademicText(restored, targetLang),
      };
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, remaining.length) }, () => worker()));
  return results;
}

function packForBatch<T extends { protectedText: string }>(
  items: T[],
  maxChars: number,
  maxItems: number
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let charCount = 0;

  for (const item of items) {
    if (
      current.length > 0 &&
      (current.length >= maxItems || charCount + item.protectedText.length + 16 > maxChars)
    ) {
      batches.push(current);
      current = [];
      charCount = 0;
    }
    current.push(item);
    charCount += item.protectedText.length + 16;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function callGoogleGtxBatch(texts: string[], targetGoogleCode: string): Promise<string[]> {
  if (texts.length === 1) {
    return [await callGoogleGtxSingle(texts[0], targetGoogleCode)];
  }

  const sep = '\n\nBFBLKSEP\n\n';
  const combined = texts.join(sep);
  const translatedCombined = await callGoogleGtxSingle(combined, targetGoogleCode);
  const split = translatedCombined.split(/\s*BFBLKSEP\s*/i).map((s) => s.trim());

  if (split.length === texts.length && split.every((s) => s.length > 0)) {
    return split;
  }

  // Fallback to individual GTX calls if separator was altered
  const out: string[] = [];
  for (let i = 0; i < texts.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 120));
    out.push(await callGoogleGtxSingle(texts[i], targetGoogleCode));
  }
  return out;
}

async function callGoogleGtxSingle(text: string, targetGoogleCode: string): Promise<string> {
  const chunks = splitIntoSentenceChunks(text, 1800);
  const translatedParts: string[] = [];

  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 120));
    }

    const params = new URLSearchParams({
      client: 'gtx',
      sl: 'auto',
      tl: targetGoogleCode,
      dt: 't',
    });

    const res = await fetch(
      `https://translate.googleapis.com/translate_a/single?${params.toString()}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'Mozilla/5.0',
        },
        body: new URLSearchParams({ q: chunks[i] }).toString(),
        signal: AbortSignal.timeout(12000),
      }
    );

    if (res.status === 429) {
      // Back off from Google GTX for 5 minutes and switch smoothly to Wikimedia MinT
      googleRateLimitedUntil = Date.now() + 300_000;
      throw new Error('Google GTX rate-limited (HTTP 429)');
    }

    if (!res.ok) {
      throw new Error(`Free translation service HTTP ${res.status}`);
    }

    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw new Error('Unexpected response format from Google GTX');
    }

    const segments = data[0] as Array<[string, ...unknown[]]>;
    translatedParts.push(
      segments
        .map((seg) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
        .join('')
        .trim()
    );
  }

  return joinTranslatedChunks(translatedParts, targetGoogleCode);
}

/**
 * Wikimedia Foundation's official open-source MinT Neural Machine Translation API.
 * Uses Wikipedia's redundant production cxserver cluster first, falling back to wmcloud,
 * with automatic retry on transient 5xx responses and OpenCC cn->twp for Traditional Chinese.
 */
async function callWikimediaMinT(text: string, targetLang: TargetLanguage): Promise<string> {
  const mintTarget = WIKIMEDIA_LANG_MAP[targetLang] ?? 'zh';
  const chunks = splitIntoSentenceChunks(text, 1600);
  const parts: string[] = [];

  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 120));
    }
    const translated = await translateSingleWikimediaChunk(chunks[i], mintTarget);
    parts.push(
      targetLang === 'zh-TW' ? convertSimplifiedToTaiwanTraditional(translated) : translated
    );
  }

  return joinTranslatedChunks(parts, targetLang);
}

async function translateSingleWikimediaChunk(chunk: string, mintTarget: string): Promise<string> {
  const escapedHtml = chunk
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Primary: Wikipedia production cxserver cluster (with 1 automatic retry on transient 5xx)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(
        `https://cxserver.wikimedia.org/v2/translate/en/${encodeURIComponent(mintTarget)}/MinT`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Bifolio-Paper-Reader/1.0 (https://github.com/matthew930823/bifolio)',
          },
          body: JSON.stringify({ html: `<div>${escapedHtml}</div>` }),
          signal: AbortSignal.timeout(15000),
        }
      );

      if (res.ok) {
        const data = (await res.json()) as { contents?: string };
        const rawHtml = data?.contents ?? '';
        const plain = decodeBasicHtmlEntities(rawHtml.replace(/<[^>]+>/g, '')).trim();
        if (plain) return plain;
      } else if (res.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      break;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
    }
  }

  // Secondary: Wikimedia Cloud MinT endpoint
  const res = await fetch('https://translate.wmcloud.org/api/translate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Bifolio-Paper-Reader/1.0 (https://github.com/matthew930823/bifolio)',
    },
    body: JSON.stringify({
      source_language: 'en',
      target_language: mintTarget,
      content: chunk,
      format: 'text',
    }),
    signal: AbortSignal.timeout(18000),
  });

  if (!res.ok) {
    throw new Error(`Wikimedia MinT HTTP ${res.status}`);
  }

  const data = (await res.json()) as { translation?: string };
  const translated = data?.translation?.trim();
  if (!translated) {
    throw new Error('Wikimedia MinT returned empty translation');
  }
  return translated;
}

function decodeBasicHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

async function callMyMemoryChunked(text: string, targetCode: string): Promise<string> {
  const chunks = splitIntoSentenceChunks(text, 420);
  const translatedParts: string[] = [];

  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 90));
    }
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      chunks[i]
    )}&langpair=en|${encodeURIComponent(targetCode)}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (res.status === 429) {
      myMemoryRateLimitedUntil = Date.now() + 600_000;
      throw new Error('MyMemory rate-limited (HTTP 429)');
    }
    if (!res.ok) {
      throw new Error(`Fallback translation HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const part = data?.responseData?.translatedText?.trim();
    if (!part || /MYMEMORY WARNING:/i.test(part)) {
      myMemoryRateLimitedUntil = Date.now() + 600_000;
      throw new Error(part || 'Fallback translation returned empty text');
    }
    translatedParts.push(part);
  }

  return joinTranslatedChunks(translatedParts, targetCode);
}

function joinTranslatedChunks(parts: string[], targetCode: string): string {
  const isCjk =
    targetCode.startsWith('zh') || targetCode === 'ja' || targetCode === 'ko';
  return parts.join(isCjk ? '' : ' ').trim();
}

// ---------------------------------------------------------------------------
// BYOK LLM Providers (OpenAI-Compatible, Gemini, Anthropic)
// ---------------------------------------------------------------------------

function buildAcademicSystemPrompt(targetLang: TargetLanguage, glossary: GlossaryEntry[]): string {
  const lang = getLanguageOption(targetLang);
  return `You are an expert academic paper translator specializing in computer science, AI, physics, and engineering literature.
Translate each input text block into natural, precise, publication-quality ${lang.label} (${lang.nativeName}).

Strict Rules:
1. Preserve academic tone, clarity, and conciseness so translations fit cleanly into the original two-column PDF layout without excessive verbosity.
2. Keep inline mathematical symbols, variable names, citations (e.g., "(Haveliwala, 2002)", "[12]"), model names, and dataset names accurate.
3. For figure/table captions (e.g., "Figure 1.", "Table 2."), keep the numbered prefix clear (e.g., "圖 1." / "表 2." for Chinese, or localized equivalent).
4. Return ONLY a valid JSON object matching this exact schema with NO extra prose:
{"translations": [{"id": "<same id>", "text": "<translated text>"}]}
5. Every input block ID must appear exactly once in the output array.${buildGlossaryPromptInstructions(glossary)}`;
}

async function callOpenAiCompatibleJson(opts: {
  apiKey: string;
  model: string;
  baseUrl: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const endpoint = `${opts.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (opts.apiKey) {
    headers.Authorization = `Bearer ${opts.apiKey}`;
  }

  const requestBody: Record<string, unknown> = {
    model: opts.model,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: opts.systemPrompt },
      { role: 'user', content: opts.userPrompt },
    ],
  };

  let res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(45000),
  });

  // Reasoning / newer frontier models may reject custom temperature or json_object mode — retry gracefully
  if (res.status === 400) {
    const errPreview = await res.text().catch(() => '');
    const lower = errPreview.toLowerCase();
    const shouldDropTemp = lower.includes('temperature');
    const shouldDropFormat = lower.includes('response_format');
    if (shouldDropTemp || shouldDropFormat) {
      const retryBody = { ...requestBody };
      if (shouldDropTemp) delete retryBody.temperature;
      if (shouldDropFormat) delete retryBody.response_format;
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(retryBody),
        signal: AbortSignal.timeout(45000),
      });
    } else {
      throw new Error(`LLM API 錯誤 (400): ${errPreview.slice(0, 200)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LLM API 錯誤 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('LLM API 回傳內容為空');
  }
  return content;
}

async function callGeminiJson(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    opts.model
  )}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': opts.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: opts.userPrompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API 錯誤 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
  };
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const answerPart = parts.find((p) => !p.thought && typeof p.text === 'string' && p.text.trim());
  const content = answerPart?.text ?? parts[0]?.text;
  if (!content) {
    throw new Error('Gemini API 回傳內容為空');
  }
  return content;
}

async function callAnthropicJson(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': opts.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: opts.model,
      max_tokens: 4096,
      temperature: 0.2,
      system: opts.systemPrompt,
      messages: [{ role: 'user', content: opts.userPrompt }],
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic API 錯誤 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const content = data?.content?.find((c) => c.type === 'text')?.text;
  if (!content) {
    throw new Error('Anthropic API 回傳內容為空');
  }
  return content;
}

// ---------------------------------------------------------------------------
// Parsing & Post-Processing Utilities
// ---------------------------------------------------------------------------

function chunkBlocks(
  blocks: TranslateBlockInput[],
  maxItems: number,
  maxChars: number
): TranslateBlockInput[][] {
  const chunks: TranslateBlockInput[][] = [];
  let current: TranslateBlockInput[] = [];
  let currentChars = 0;

  for (const b of blocks) {
    if (current.length > 0 && (current.length >= maxItems || currentChars + b.text.length > maxChars)) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(b);
    currentChars += b.text.length;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function parseBatchJsonTranslations(
  raw: string,
  expectedBlocks: TranslateBlockInput[]
): TranslateResponseItem[] {
  const parsed = extractJsonObject(raw);
  const list = Array.isArray(parsed?.translations) ? parsed.translations : [];
  const byId = new Map<string, string>();

  for (const item of list) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as Record<string, unknown>).id === 'string' &&
      typeof (item as Record<string, unknown>).text === 'string'
    ) {
      byId.set((item as Record<string, string>).id, (item as Record<string, string>).text.trim());
    }
  }

  return expectedBlocks.map((block, index) => {
    const matched = byId.get(block.id);
    if (matched) {
      return { id: block.id, translatedText: matched };
    }
    // Positional fallback if model altered ID casing slightly
    const positional = list[index] as Record<string, unknown> | undefined;
    if (positional && typeof positional.text === 'string') {
      return { id: block.id, translatedText: positional.text.trim() };
    }
    return { id: block.id, translatedText: block.text };
  });
}

function postProcessAcademicText(text: string, targetLang: TargetLanguage): string {
  let clean = text.replace(/\s+/g, ' ').trim();
  if (targetLang === 'zh-TW' || targetLang === 'zh-CN') {
    clean = clean
      // Convert stray ASCII commas between CJK characters (common in NMT output)
      .replace(/([\u4e00-\u9fff])\s*,\s*([\u4e00-\u9fffA-Za-z])/g, '$1，$2')
      .replace(/\s+([，。、；：！？）】」』])/g, '$1')
      .replace(/([（【「『])\s+/g, '$1');
  }
  return clean;
}
