import React, { useEffect, useState } from 'react';
import { X, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import type { AppSettings, GeminiModelId, TestMode } from '../../shared/types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  hasServerApiKey: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  hasServerApiKey,
  onUpdateSettings,
  onClose,
}) => {
  const [showKey, setShowKey] = useState(false);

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
          className="px-6 py-4 border-b flex items-center justify-between"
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

        <div className="p-6 space-y-5">
          {/* Gemini API Key */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="settings-api-key"
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-secondary)' }}
              >
                Gemini API Key
              </label>
              {hasServerApiKey && (
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium"
                  style={{ color: 'var(--correct)' }}
                >
                  <CheckCircle2 size={13} />
                  .env active
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="settings-api-key"
                type={showKey ? 'text' : 'password'}
                value={settings.geminiApiKey}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, geminiApiKey: e.target.value })
                }
                placeholder={hasServerApiKey ? 'Override .env key…' : 'AIza…'}
                className="w-full h-10 pl-3 pr-10 rounded-lg border text-sm font-mono"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1"
                style={{ color: 'var(--text-muted)' }}
              >
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {/* Model Selection */}
          <div className="space-y-2">
            <div
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              Model
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                    className="text-left p-3 rounded-xl border transition-colors"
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
                    <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Test Mode */}
          <div className="flex items-center justify-between gap-4">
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
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold capitalize"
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

          {/* Read Aloud Toggle */}
          <div className="flex items-center justify-between gap-4">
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
