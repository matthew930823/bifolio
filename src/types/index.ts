export type ThemeId = 'paper-light' | 'warm-sepia' | 'dark-ink';

export type ViewMode = 'layout-preserving' | 'reflow';

export type PaneLayout = 'split' | 'original' | 'translated';

export type TranslationProviderId =
  | 'free'
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'deepseek'
  | 'ollama'
  | 'custom';

export type TargetLanguage =
  | 'zh-TW'
  | 'zh-CN'
  | 'ja'
  | 'ko'
  | 'en'
  | 'es'
  | 'fr'
  | 'de';

export interface LanguageOption {
  code: TargetLanguage;
  label: string;
  nativeName: string;
  googleCode: string;
}

export const TARGET_LANGUAGES: LanguageOption[] = [
  { code: 'zh-TW', label: 'Traditional Chinese', nativeName: '繁體中文', googleCode: 'zh-TW' },
  { code: 'zh-CN', label: 'Simplified Chinese', nativeName: '简体中文', googleCode: 'zh-CN' },
  { code: 'ja', label: 'Japanese', nativeName: '日本語', googleCode: 'ja' },
  { code: 'ko', label: 'Korean', nativeName: '한국어', googleCode: 'ko' },
  { code: 'en', label: 'English', nativeName: 'English', googleCode: 'en' },
  { code: 'es', label: 'Spanish', nativeName: 'Español', googleCode: 'es' },
  { code: 'fr', label: 'French', nativeName: 'Français', googleCode: 'fr' },
  { code: 'de', label: 'German', nativeName: 'Deutsch', googleCode: 'de' },
];

export interface ProviderPreset {
  id: TranslationProviderId;
  name: string;
  shortName: string;
  description: string;
  requiresKey: boolean;
  defaultModel: string;
  suggestedModels: string[];
  defaultBaseUrl: string;
}

export const PROVIDER_PRESETS: Record<TranslationProviderId, ProviderPreset> = {
  free: {
    id: 'free',
    name: 'Built-in Free Translator',
    shortName: '免費引擎',
    description: '開箱即用，免填 API Key，適合快速上手與初讀論文。',
    requiresKey: false,
    defaultModel: 'gtx-free',
    suggestedModels: ['gtx-free'],
    defaultBaseUrl: '',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    description: '速度快、長上下文佳，學術語境與數學符號保留表現優秀。',
    requiresKey: true,
    defaultModel: 'gemini-3.8-flash',
    suggestedModels: [
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-4-carbon',
    ],
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    description: '穩定精準的學術翻譯與概念解析。',
    requiresKey: true,
    defaultModel: 'gpt-6-luna',
    suggestedModels: ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra'],
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    description: '中英文學術翻譯流暢自然，性價比高。',
    requiresKey: true,
    defaultModel: 'deepseek-flash',
    suggestedModels: ['deepseek-flash', 'deepseek-v4-pro'],
    defaultBaseUrl: 'https://api.deepseek.com/v1',
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    description: '細膩的學術文風與精準的專業術語表達。',
    requiresKey: true,
    defaultModel: 'claude-haiku-5-5',
    suggestedModels: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
    defaultBaseUrl: 'https://api.anthropic.com',
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (Local)',
    shortName: 'Ollama',
    description: '完全在本機執行的開源模型，零費用且完全離線私密。',
    requiresKey: false,
    defaultModel: 'qwen3:8b',
    suggestedModels: ['qwen3:8b', 'qwen3:14b', 'gemma3:12b', 'llama3.3:8b'],
    defaultBaseUrl: 'http://localhost:11434/v1',
  },
  custom: {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    shortName: '自訂 API',
    description: '相容 OpenRouter、Groq、vLLM、Together 等任何 OpenAI 格式端點。',
    requiresKey: false,
    defaultModel: 'gpt-4o-mini',
    suggestedModels: [],
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
  },
};

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
  mode: 'keep' | 'translate';
  caseSensitive: boolean;
  note?: string;
  createdAt: number;
}

export interface ReaderSettings {
  theme: ThemeId;
  viewMode: ViewMode;
  targetLang: TargetLanguage;
  provider: TranslationProviderId;
  apiKeys: Partial<Record<TranslationProviderId, string>>;
  models: Partial<Record<TranslationProviderId, string>>;
  baseUrls: Partial<Record<TranslationProviderId, string>>;
  syncScroll: boolean;
  translateReferences: boolean;
  autoTranslateVisible: boolean;
  reflowFontScale: number;
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'paper-light',
  viewMode: 'layout-preserving',
  targetLang: 'zh-TW',
  provider: 'free',
  apiKeys: {},
  models: {},
  baseUrls: {},
  syncScroll: true,
  translateReferences: false,
  autoTranslateVisible: true,
  reflowFontScale: 1,
};

export interface PaperRecord {
  id: string;
  title: string;
  authors: string;
  source: 'upload' | 'arxiv';
  arxivId?: string;
  fileName: string;
  pageCount: number;
  fileSize: number;
  currentPage: number;
  lastOpenedAt: number;
  createdAt: number;
  thumbnailDataUrl?: string;
}

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type LayoutBlockKind =
  | 'title'
  | 'heading'
  | 'paragraph'
  | 'caption'
  | 'list'
  | 'footnote'
  | 'reference'
  | 'formula'
  | 'figure_label'
  | 'metadata';

export interface LayoutBlock {
  id: string;
  pageNumber: number;
  order: number;
  column: 'left' | 'right' | 'full';
  kind: LayoutBlockKind;
  translatable: boolean;
  text: string;
  bbox: NormalizedBox;
  maxBottomY: number;
  fontSizeRatio: number;
  lineHeightRatio: number;
  lineCount: number;
  isBold: boolean;
  isItalic: boolean;
  textAlign: 'left' | 'center' | 'justify';
  indentRatio: number;
}

export interface PageLayout {
  pageNumber: number;
  width: number;
  height: number;
  aspectRatio: number;
  isTwoColumn: boolean;
  gutterX: number | null;
  bodyFontSizeRatio: number;
  blocks: LayoutBlock[];
  analyzerVersion: number;
}

export type HighlightColor = 'amber' | 'mint' | 'sky' | 'rose';

export interface AnnotationRecord {
  id: string;
  paperId: string;
  pageNumber: number;
  side?: 'original' | 'translated';
  blockId?: string;
  quote: string;
  translation?: string;
  note: string;
  color: HighlightColor;
  rects?: NormalizedBox[];
  createdAt: number;
  updatedAt: number;
}

export interface TranslationCacheRecord {
  cacheKey: string;
  paperId: string;
  pageNumber: number;
  blockId: string;
  targetLang: TargetLanguage;
  providerSignature: string;
  glossaryHash: string;
  translatedText: string;
  createdAt: number;
}

export interface BlockTranslationState {
  status: 'idle' | 'pending' | 'done' | 'error';
  text?: string;
  error?: string;
  fromCache?: boolean;
}
