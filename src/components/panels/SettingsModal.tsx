'use client';

import { useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Palette,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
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

  if (!open) return null;

  const activePreset = PROVIDER_PRESETS[settings.provider];
  const currentApiKey = settings.apiKeys[settings.provider] ?? '';
  const currentModel = settings.models[settings.provider] ?? activePreset.defaultModel;
  const currentBaseUrl = settings.baseUrls[settings.provider] ?? activePreset.defaultBaseUrl;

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

                  {/* Model Name */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                      模型名稱
                    </label>
                    <input
                      type="text"
                      value={currentModel}
                      onChange={(e) => updateProviderField('models', e.target.value)}
                      placeholder={activePreset.defaultModel}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono-code text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    {activePreset.suggestedModels.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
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
