import { PROVIDER_PRESETS, type TranslationProviderId } from '@/types';

export interface DiscoveredModel {
  id: string;
  label?: string;
  created?: number;
}

export interface DiscoverModelsPayload {
  provider: TranslationProviderId;
  apiKey?: string;
  baseUrl?: string;
}

const EXCLUDED_MODEL_PATTERNS = [
  /embedding/i,
  /embed-/i,
  /\bwhisper\b/i,
  /\btts\b/i,
  /-tts\b/i,
  /dall-e/i,
  /moderation/i,
  /transcribe/i,
  /realtime/i,
  /native-audio/i,
  /\bimagen\b/i,
  /\bveo\b/i,
  /\blyria\b/i,
  /\bsora\b/i,
  /\baqa\b/i,
  /\bbison\b/i,
  /\bgecko\b/i,
  /\bbabbage\b/i,
  /\bdavinci\b/i,
  /gpt-image/i,
  /robotics/i,
];

function isNonTextGenerationModel(id: string): boolean {
  return EXCLUDED_MODEL_PATTERNS.some((re) => re.test(id));
}

function parseGeminiGenerationRank(id: string): number {
  const m = id.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  if (!m) return 0;
  const major = Number.parseInt(m[1], 10) || 0;
  const minor = Number.parseInt(m[2] ?? '0', 10) || 0;
  return major * 100 + minor;
}

/**
 * Normalizes, filters non-chat/non-text models, deduplicates, and sorts
 * discovered models so the newest / most useful models appear first.
 */
export function filterAndSortDiscoveredModels(
  provider: TranslationProviderId,
  raw: DiscoveredModel[]
): DiscoveredModel[] {
  const seen = new Set<string>();
  const cleaned: DiscoveredModel[] = [];

  for (const item of raw) {
    if (!item || typeof item.id !== 'string') continue;
    let id = item.id.trim();
    if (provider === 'gemini' && id.startsWith('models/')) {
      id = id.slice('models/'.length);
    }
    if (!id || seen.has(id)) continue;

    if (provider !== 'ollama' && isNonTextGenerationModel(id)) {
      continue;
    }
    if (provider === 'gemini' && /-live\b/i.test(id)) {
      continue;
    }

    seen.add(id);
    cleaned.push({
      id,
      label: item.label?.trim() || undefined,
      created: typeof item.created === 'number' ? item.created : undefined,
    });
  }

  if (provider === 'gemini') {
    cleaned.sort((a, b) => {
      const rankDiff = parseGeminiGenerationRank(b.id) - parseGeminiGenerationRank(a.id);
      if (rankDiff !== 0) return rankDiff;
      return a.id.localeCompare(b.id);
    });
  } else if (provider === 'openai') {
    cleaned.sort((a, b) => {
      const timeDiff = (b.created ?? 0) - (a.created ?? 0);
      if (timeDiff !== 0) return timeDiff;
      return b.id.localeCompare(a.id);
    });
  }

  return cleaned;
}

function resolveServerEnvKey(provider: TranslationProviderId, clientKey?: string): string {
  const trimmed = clientKey?.trim();
  if (trimmed) return trimmed;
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

function assertValidHttpUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('API Base URL 格式不正確，請輸入完整的 http:// 或 https:// 網址。');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('僅支援 http:// 或 https:// 的 API Base URL。');
  }
  return parsed.toString().replace(/\/+$/, '');
}

function formatBytesToGb(bytes?: number): string | undefined {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return undefined;
  return `${(bytes / (1024 ** 3)).toFixed(1)} GB`;
}

export async function discoverProviderModels(
  payload: DiscoverModelsPayload
): Promise<{ models: DiscoveredModel[]; endpoint: string }> {
  const { provider } = payload;
  if (provider === 'free') {
    return { models: [], endpoint: 'built-in' };
  }

  const preset = PROVIDER_PRESETS[provider];
  if (!preset) {
    throw new Error(`不支援的翻譯供應商：${String(provider)}`);
  }

  const apiKey = resolveServerEnvKey(provider, payload.apiKey);
  if (preset.requiresKey && !apiKey) {
    throw new Error(`請先輸入 ${preset.shortName} API Key，再點擊抓取可用模型。`);
  }

  const rawBaseUrl =
    payload.baseUrl?.trim() ||
    (provider === 'ollama'
      ? process.env.OLLAMA_BASE_URL || preset.defaultBaseUrl
      : preset.defaultBaseUrl);

  if (provider === 'gemini') {
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Gemini 抓取模型失敗 (${res.status})：${txt.slice(0, 180)}`);
    }
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const rawItems: DiscoveredModel[] = (data.models ?? [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => ({
        id: m.name ?? '',
        label: m.displayName,
      }));
    return { models: filterAndSortDiscoveredModels('gemini', rawItems), endpoint };
  }

  if (provider === 'anthropic') {
    const endpoint = 'https://api.anthropic.com/v1/models?limit=100';
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Anthropic 抓取模型失敗 (${res.status})：${txt.slice(0, 180)}`);
    }
    const data = (await res.json()) as {
      data?: Array<{ id?: string; display_name?: string; created_at?: string }>;
    };
    const rawItems: DiscoveredModel[] = (data.data ?? []).map((m) => ({
      id: m.id ?? '',
      label: m.display_name,
      created: m.created_at ? Date.parse(m.created_at) : undefined,
    }));
    return { models: filterAndSortDiscoveredModels('anthropic', rawItems), endpoint };
  }

  const baseUrl = assertValidHttpUrl(rawBaseUrl);

  if (provider === 'ollama') {
    const ollamaOrigin = baseUrl.replace(/\/v1$/i, '');
    const tagsEndpoint = `${ollamaOrigin}/api/tags`;
    try {
      const res = await fetch(tagsEndpoint, {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          models?: Array<{ name?: string; size?: number }>;
        };
        const rawItems: DiscoveredModel[] = (data.models ?? []).map((m) => ({
          id: m.name ?? '',
          label: formatBytesToGb(m.size),
        }));
        return {
          models: filterAndSortDiscoveredModels('ollama', rawItems),
          endpoint: tagsEndpoint,
        };
      }
    } catch {
      // Fall through to OpenAI-compatible /v1/models check below
    }
  }

  // OpenAI / DeepSeek / Custom / Ollama OpenAI-compatible fallback
  const endpoint = `${baseUrl}/models`;
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    if (provider === 'ollama') {
      throw new Error('無法連線至本機 Ollama（預設 http://localhost:11434），請確認 Ollama 已啟動。');
    }
    throw new Error(
      `無法連線至 ${endpoint}：${err instanceof Error ? err.message : '網路錯誤'}`
    );
  }

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`${preset.shortName} 抓取模型失敗 (${res.status})：${txt.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    data?: Array<{ id?: string; created?: number; name?: string }>;
    models?: Array<{ id?: string; name?: string }>;
  };

  const list = Array.isArray(data.data)
    ? data.data.map((m) => ({ id: m.id ?? m.name ?? '', created: m.created }))
    : Array.isArray(data.models)
      ? data.models.map((m) => ({ id: m.id ?? m.name ?? '' }))
      : [];

  return {
    models: filterAndSortDiscoveredModels(provider, list),
    endpoint,
  };
}
