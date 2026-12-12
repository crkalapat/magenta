import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { AppSettings, GeminiModelId, TestMode } from '../../shared/types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(15, 14, 19, 0.56)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-lg rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-modal)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-7 py-5 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <h2
            id="settings-modal-title"
            className="text-base font-bold"
            style={{ color: 'var(--text-primary)' }}
          >
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{
              backgroundColor: 'var(--bg-surface-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-7 py-6 space-y-6">
          {/* Model Selection */}
          <div className="space-y-3">
            <div
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              Model
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  {
                    id: 'gemini-3.5-flash-lite',
                    name: 'Gemini 3.5 Flash-Lite',
                    desc: 'Faster',
                  },
                  {
                    id: 'gemini-3.5-flash',
                    name: 'Gemini 3.5 Flash',
                    desc: 'Higher accuracy',
                  },
                ] as { id: GeminiModelId; name: string; desc: string }[]
              ).map((opt) => {
                const active = settings.geminiModel === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, geminiModel: opt.id })
                    }
                    className="text-left p-3.5 rounded-xl border transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--accent-soft)'
                        : 'var(--bg-canvas)',
                      borderColor: active
                        ? 'var(--accent-ring)'
                        : 'var(--border-subtle)',
                    }}
                  >
                    <div
                      className="text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {opt.name}
                    </div>
                    <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Test Mode */}
          <div
            className="pt-6 border-t flex items-center justify-between gap-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Default Mode
            </div>
            <div
              className="inline-flex rounded-xl p-1 border shrink-0"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {(['test', 'practice'] as TestMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, defaultMode: mode })}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize"
                  style={{
                    backgroundColor:
                      settings.defaultMode === mode ? 'var(--bg-surface)' : 'transparent',
                    color:
                      settings.defaultMode === mode
                        ? 'var(--text-primary)'
                        : 'var(--text-secondary)',
                    boxShadow:
                      settings.defaultMode === mode ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Question Font Size Slider */}
          <div
            className="pt-6 border-t space-y-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="settings-question-font-size"
                className="text-sm font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Question Font Size
              </label>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, questionFontScale: 1 })
                }
                disabled={settings.questionFontScale === 1}
                title="Reset to 100%"
                className="text-xs font-bold px-2.5 py-1 rounded-md disabled:cursor-default"
                style={{
                  backgroundColor:
                    settings.questionFontScale === 1
                      ? 'var(--bg-surface-subtle)'
                      : 'var(--accent-soft)',
                  color:
                    settings.questionFontScale === 1
                      ? 'var(--text-secondary)'
                      : 'var(--accent-ink)',
                }}
              >
                {Math.round(settings.questionFontScale * 100)}%
              </button>
            </div>

            <div className="flex items-center gap-3.5 py-1">
              <span
                className="text-xs font-bold select-none"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              >
                A
              </span>
              <input
                id="settings-question-font-size"
                type="range"
                min={0.75}
                max={1.5}
                step={0.05}
                value={settings.questionFontScale}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    questionFontScale: Number(e.target.value),
                  })
                }
                className="flex-1 h-2 rounded-lg cursor-pointer"
                style={{ accentColor: 'var(--accent)' }}
              />
              <span
                className="text-lg font-bold select-none leading-none"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              >
                A
              </span>
            </div>

            <div
              className="rounded-xl border px-4 py-3 overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <div
                className="font-semibold leading-snug"
                style={{ fontSize: `${(1.05 * settings.questionFontScale).toFixed(3)}rem` }}
              >
                Which sentence best supports the main idea?
              </div>
            </div>
          </div>

          {/* Read Aloud Toggle */}
          <div
            className="pt-6 border-t flex items-center justify-between gap-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Auto Read-Aloud
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.readAloud}
              onClick={() =>
                onUpdateSettings({ ...settings, readAloud: !settings.readAloud })
              }
              className="w-11 h-6 rounded-full p-0.5 transition-colors shrink-0"
              style={{
                backgroundColor: settings.readAloud
                  ? 'var(--accent)'
                  : 'var(--border-strong)',
              }}
            >
              <span
                className="block w-5 h-5 rounded-full bg-white transition-transform"
                style={{
                  transform: settings.readAloud ? 'translateX(20px)' : 'translateX(0)',
                }}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
