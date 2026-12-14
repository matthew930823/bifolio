'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Palette,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { DiscoveredModel } from '@/lib/translation/modelDiscovery';
import {
  PROVIDER_PRESETS,
  TARGET_LANGUAGES,
  type ReaderSettings,
  type ThemeId,
  type TranslationProviderId,
} from '@/types';

interface SettingsModalProps {
  open: boolean;
  settings: ReaderSettings;
  hasActivePaper: boolean;
  onClose: () => void;
  onChange: (next: ReaderSettings) => void;
  onClearCurrentPaperCache?: () => Promise<void>;
}

const PROVIDER_ORDER: TranslationProviderId[] = [
  'free',
  'gemini',
  'openai',
  'deepseek',
  'anthropic',
  'ollama',
  'custom',
];

const THEME_CARDS: Array<{
  id: ThemeId;
  name: string;
  desc: string;
  swatchBg: string;
  swatchInk: string;
  swatchAccent: string;
}> = [
  {
    id: 'paper-light',
    name: '雪白紙感',
    desc: '明亮清晰，還原紙本印刷質感',
    swatchBg: '#f5f4ef',
    swatchInk: '#1a1917',
    swatchAccent: '#26537c',
  },
  {
    id: 'warm-sepia',
    name: '護眼暖紙',
    desc: '柔和象牙色，適合長時間精讀',
    swatchBg: '#f3ece0',
    swatchInk: '#2b231a',
    swatchAccent: '#825329',
  },
  {
    id: 'dark-ink',
    name: '深夜專注',
    desc: '低眩光深墨，PDF 智慧反相護眼',
    swatchBg: '#181a1f',
    swatchInk: '#eceae4',
    swatchAccent: '#6ea8dc',
  },
];

export function SettingsModal({
  open,
  settings,
  hasActivePaper,
  onClose,
  onChange,
  onClearCurrentPaperCache,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'engine' | 'reading'>('engine');
  const [showKey, setShowKey] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [fetchingProvider, setFetchingProvider] = useState<TranslationProviderId | null>(null);
  const [fetchedModels, setFetchedModels] = useState<
    Partial<Record<TranslationProviderId, DiscoveredModel[]>>
  >({});
  const [fetchErrors, setFetchErrors] = useState<
    Partial<Record<TranslationProviderId, string>>
  >({});
  const [modelSearch, setModelSearch] = useState('');

  if (!open) return null;

  const activePreset = PROVIDER_PRESETS[settings.provider];
  const currentApiKey = settings.apiKeys[settings.provider] ?? '';
  const currentModel = settings.models[settings.provider] ?? activePreset.defaultModel;
  const currentBaseUrl = settings.baseUrls[settings.provider] ?? activePreset.defaultBaseUrl;
  const liveModels = fetchedModels[settings.provider];
  const liveFetchError = fetchErrors[settings.provider];
  const isFetchingCurrent = fetchingProvider === settings.provider;

  const updateProviderField = (
    field: 'apiKeys' | 'models' | 'baseUrls',
    value: string
  ) => {
    onChange({
      ...settings,
      [field]: {
        ...settings[field],
        [settings.provider]: value,
      },
    });
  };

  const handleFetchModels = async () => {
    const provider = settings.provider;
    if (provider === 'free') return;

    setFetchingProvider(provider);
    setFetchErrors((prev) => ({ ...prev, [provider]: undefined }));

    try {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: currentApiKey,
          baseUrl: currentBaseUrl,
        }),
      });
      const data = (await res.json()) as {
        models?: DiscoveredModel[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `抓取失敗 (HTTP ${res.status})`);
      }
      const list = Array.isArray(data.models) ? data.models : [];
      if (list.length === 0) {
        setFetchErrors((prev) => ({
          ...prev,
          [provider]:
            provider === 'ollama'
              ? '已連上本機 Ollama，但尚未下載任何模型（請先執行 ollama pull qwen3:8b）。'
              : '此 API 端點未回傳可用的文字模型，您仍可直接手動輸入模型 ID。',
        }));
      }
      setFetchedModels((prev) => ({ ...prev, [provider]: list }));
      setModelSearch('');
    } catch (err) {
      setFetchErrors((prev) => ({
        ...prev,
        [provider]: err instanceof Error ? err.message : '無法抓取模型清單',
      }));
    } finally {
      setFetchingProvider((curr) => (curr === provider ? null : curr));
    }
  };

  const handleClearCache = async () => {
    if (!onClearCurrentPaperCache) return;
    await onClearCurrentPaperCache();
    setCleared(true);
    setTimeout(() => setCleared(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">偏好與翻譯設定</h2>
            <p className="text-xs text-[var(--text-muted)]">
              所有設定與 API Key 僅儲存於您的瀏覽器本機，不會上傳至伺服器。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉設定"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 pt-2">
          <button
            type="button"
            onClick={() => setTab('engine')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              tab === 'engine'
                ? 'border-[var(--accent)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Languages className="h-3.5 w-3.5" />
            翻譯引擎與語言
          </button>
          <button
            type="button"
            onClick={() => setTab('reading')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              tab === 'reading'
                ? 'border-[var(--accent)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            外觀主題與閱讀行為
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {tab === 'engine' ? (
            <>
              {/* Target Language */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[var(--text-primary)]">
                  目標翻譯語言
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {TARGET_LANGUAGES.map((lang) => {
                    const active = settings.targetLang === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => onChange({ ...settings, targetLang: lang.code })}
                        className={`rounded-lg border px-2.5 py-2 text-left text-xs transition-all ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div>{lang.nativeName}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{lang.code}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Provider Selector */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[var(--text-primary)]">
                  翻譯引擎（雙軌制）
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {PROVIDER_ORDER.map((pid) => {
                    const preset = PROVIDER_PRESETS[pid];
                    const active = settings.provider === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => onChange({ ...settings, provider: pid })}
                        className={`flex flex-col rounded-xl border p-3 text-left transition-all ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {preset.shortName}
                          </span>
                          {pid === 'free' && (
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700 dark:text-emerald-300">
                              免設定
                            </span>
                          )}
                        </div>
                        <span className="mt-1 line-clamp-2 text-[11px] leading-snug text-[var(--text-muted)]">
                          {preset.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Provider Configuration */}
              {settings.provider !== 'free' && (
                <div className="space-y-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {activePreset.name} 連線設定
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      本機安全儲存
                    </span>
                  </div>

                  {/* API Key */}
                  {(activePreset.requiresKey || settings.provider === 'custom') && (
                    <div className="space-y-1">
                      <label className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                        <KeyRound className="h-3 w-3" />
                        API Key {settings.provider === 'custom' ? '（選填）' : ''}
                      </label>
                      <div className="relative">
                        <input
                          type={showKey ? 'text' : 'password'}
                          value={currentApiKey}
                          onChange={(e) => updateProviderField('apiKeys', e.target.value)}
                          placeholder={`輸入 ${activePreset.shortName} API Key...`}
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 pl-3 pr-9 font-mono-code text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((v) => !v)}
                          aria-label={showKey ? '隱藏金鑰' : '顯示金鑰'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Model Name + Live API Discovery */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                        模型名稱（可自由輸入或從 API 即時抓取）
                      </label>
                      <button
                        type="button"
                        onClick={handleFetchModels}
                        disabled={isFetchingCurrent}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${isFetchingCurrent ? 'animate-spin' : ''}`}
                        />
                        {isFetchingCurrent
                          ? '抓取中…'
                          : settings.provider === 'ollama'
                            ? '偵測本機模型'
                            : '抓取可用模型'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={currentModel}
                      onChange={(e) => updateProviderField('models', e.target.value)}
                      placeholder={activePreset.defaultModel || '輸入模型 ID，例如 gpt-6-luna'}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono-code text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />

                    {liveFetchError && (
                      <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{liveFetchError}</span>
                      </div>
                    )}

                    {/* Live fetched models from provider API */}
                    {liveModels && liveModels.length > 0 && (
                      <div className="space-y-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">
                            <Sparkles className="h-3 w-3" />
                            已從 API 取得 {liveModels.length} 個可用模型
                          </span>
                          {liveModels.length > 8 && (
                            <div className="relative w-36">
                              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-muted)]" />
                              <input
                                type="text"
                                value={modelSearch}
                                onChange={(e) => setModelSearch(e.target.value)}
                                placeholder="篩選模型..."
                                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] py-0.5 pl-6 pr-2 text-[10.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pt-0.5">
                          {liveModels
                            .filter((m) => {
                              const q = modelSearch.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                m.id.toLowerCase().includes(q) ||
                                (m.label?.toLowerCase().includes(q) ?? false)
                              );
                            })
                            .map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                title={m.label ? `${m.id} (${m.label})` : m.id}
                                onClick={() => updateProviderField('models', m.id)}
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono-code text-[10.5px] transition-colors ${
                                  currentModel === m.id
                                    ? 'bg-[var(--accent)] text-white'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                }`}
                              >
                                <span>{m.id}</span>
                                {m.label && m.label !== m.id && (
                                  <span className="font-sans text-[9.5px] opacity-70">
                                    · {m.label}
                                  </span>
                                )}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Built-in recommended presets */}
                    {activePreset.suggestedModels.length > 0 && (
                      <div className="space-y-1 pt-0.5">
                        <span className="text-[10px] text-[var(--text-muted)]">
                          常用推薦型號：
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activePreset.suggestedModels.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => updateProviderField('models', m)}
                              className={`rounded-md px-2 py-0.5 font-mono-code text-[10px] transition-colors ${
                                currentModel === m
                                  ? 'bg-[var(--accent)] text-white'
                                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Base URL for Ollama / Custom / OpenAI-compatible */}
                  {(settings.provider === 'ollama' ||
                    settings.provider === 'custom' ||
                    settings.provider === 'openai' ||
                    settings.provider === 'deepseek') && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                        API Base URL
                      </label>
                      <input
                        type="url"
                        value={currentBaseUrl}
                        onChange={(e) => updateProviderField('baseUrls', e.target.value)}
                        placeholder={activePreset.defaultBaseUrl}
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono-code text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Theme Swatches */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[var(--text-primary)]">閱讀主題</label>
                <div className="grid grid-cols-3 gap-2.5">
                  {THEME_CARDS.map((t) => {
                    const active = settings.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onChange({ ...settings, theme: t.id })}
                        className={`rounded-xl border p-3 text-left transition-all ${
                          active
                            ? 'border-[var(--accent)] ring-2 ring-[var(--accent-ring)]'
                            : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div
                          className="mb-2.5 flex h-12 items-end justify-between rounded-lg border border-black/10 p-2"
                          style={{ backgroundColor: t.swatchBg }}
                        >
                          <div className="space-y-1">
                            <div
                              className="h-1.5 w-10 rounded-full opacity-80"
                              style={{ backgroundColor: t.swatchInk }}
                            />
                            <div
                              className="h-1.5 w-7 rounded-full opacity-45"
                              style={{ backgroundColor: t.swatchInk }}
                            />
                          </div>
                          <div
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: t.swatchAccent }}
                          />
                        </div>
                        <div className="text-xs font-semibold text-[var(--text-primary)]">{t.name}</div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{t.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reading Toggles */}
              <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                <ToggleRow
                  title="開啟頁面時自動翻譯"
                  description="捲動至某頁時自動即時翻譯當前頁面並預載下一頁。"
                  checked={settings.autoTranslateVisible}
                  onToggle={(v) => onChange({ ...settings, autoTranslateVisible: v })}
                />
                <div className="h-[1px] bg-[var(--border-hairline)]" />
                <ToggleRow
                  title="翻譯參考文獻區塊 (References)"
                  description="預設保留英文參考文獻原貌以提升閱讀速度；若需一併翻譯可開啟此項。"
                  checked={settings.translateReferences}
                  onToggle={(v) => onChange({ ...settings, translateReferences: v })}
                />
                <div className="h-[1px] bg-[var(--border-hairline)]" />
                <ToggleRow
                  title="預設啟用左右同步捲動"
                  description="捲動原文或譯文任一側時，自動對齊另一側閱讀進度。"
                  checked={settings.syncScroll}
                  onToggle={(v) => onChange({ ...settings, syncScroll: v })}
                />
              </div>

              {/* Cache Maintenance */}
              {hasActivePaper && onClearCurrentPaperCache && (
                <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      清除目前論文的本地翻譯快取
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      若更換提示詞或想全部重新翻譯，可清除本篇快取。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearCache}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-red-400/60 hover:text-red-600"
                  >
                    {cleared ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        已清除
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-3.5 w-3.5" />
                        清除快取
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            完成並套用
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onToggle,
}: {
  title: string;
  description: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-xs font-medium text-[var(--text-primary)]">{title}</div>
        <div className="text-[11px] text-[var(--text-muted)]">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onToggle(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
