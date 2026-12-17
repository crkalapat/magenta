import React, { useEffect, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import type {
  AppSettings,
  GeminiModelId,
  TestMode,
  VisualPromptLevel,
  VoiceStyle,
} from '../../shared/types';
import {
  VOICE_SPEED_PRESETS,
  VOICE_STYLE_PRESETS,
  getGroupedEnglishVoices,
  speakVoiceSample,
  subscribeVoicesChanged,
} from '../lib/speech';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onClose: () => void;
}

const PROMPT_OPTIONS: { id: VisualPromptLevel; label: string }[] = [
  { id: 'full', label: 'Full' },
  { id: 'medium', label: 'Medium' },
  { id: 'subtle', label: 'Subtle' },
  { id: 'off', label: 'Off' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [groupedVoices, setGroupedVoices] = useState(() => getGroupedEnglishVoices());

  useEffect(() => {
    if (!isOpen) return;
    setGroupedVoices(getGroupedEnglishVoices());
    const unsub = subscribeVoicesChanged(() => {
      setGroupedVoices(getGroupedEnglishVoices());
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentPromptLevel: VisualPromptLevel = settings.visualPromptLevel ?? 'medium';
  const autoFadeOn = settings.autoFadeVisualPrompts ?? true;
  const autoSaveDriveOn = Boolean(settings.autoSaveDriveProgress);
  const currentVoiceStyle: VoiceStyle = settings.voiceStyle ?? 'human_warm';
  const currentVoiceURI = settings.voiceURI ?? '';
  const currentVoiceRate = settings.voiceRate ?? 1.0;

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
        className="w-full max-w-lg max-h-[88vh] rounded-2xl border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-modal)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-7 py-5 border-b flex items-center justify-between shrink-0"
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

        <div className="px-7 py-6 space-y-6 overflow-y-auto">
          {/* Voice & Speaking Style (Human vs. Robotic) */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Voice &amp; Speaking Style
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Compare natural human voices with steady robotic voices
                </div>
              </div>
              <button
                type="button"
                onClick={() => speakVoiceSample(settings)}
                className="h-8 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent-soft-border)',
                  color: 'var(--accent-ink)',
                }}
              >
                <Volume2 size={14} />
                <span>Test Voice</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {VOICE_STYLE_PRESETS.map((preset) => {
                const active = currentVoiceStyle === preset.id && !currentVoiceURI;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      const nextSettings: AppSettings = {
                        ...settings,
                        voiceStyle: preset.id,
                        voiceURI: '',
                      };
                      onUpdateSettings(nextSettings);
                      speakVoiceSample(nextSettings);
                    }}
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
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {preset.label}
                      </span>
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor:
                            preset.category === 'Human'
                              ? 'rgba(18, 113, 73, 0.14)'
                              : 'var(--bg-surface-subtle)',
                          color:
                            preset.category === 'Human'
                              ? 'var(--correct)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {preset.category}
                      </span>
                    </div>
                    <div
                      className="text-xs mt-1 leading-snug"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Optional Specific Device Voice Picker */}
            {(groupedVoices.human.length > 0 || groupedVoices.robotic.length > 0) && (
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-device-voice"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Specific Voice on This Device (Optional)
                </label>
                <select
                  id="settings-device-voice"
                  value={currentVoiceURI}
                  onChange={(e) => {
                    const nextSettings: AppSettings = {
                      ...settings,
                      voiceURI: e.target.value,
                    };
                    onUpdateSettings(nextSettings);
                    speakVoiceSample(nextSettings);
                  }}
                  className="w-full h-10 px-3 rounded-xl border text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">Auto — Best match for selected style</option>
                  {groupedVoices.human.length > 0 && (
                    <optgroup label="Natural / Human-Sounding Voices">
                      {groupedVoices.human.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedVoices.robotic.length > 0 && (
                    <optgroup label="Classic / Robotic Voices">
                      {groupedVoices.robotic.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            )}

            {/* Speaking Speed Selector */}
            <div className="flex items-center justify-between gap-4 pt-1">
              <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Speaking Speed
              </div>
              <div
                className="inline-flex rounded-xl p-1 border shrink-0"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {VOICE_SPEED_PRESETS.map((sp) => {
                  const active = Math.abs(currentVoiceRate - sp.rate) < 0.06;
                  return (
                    <button
                      key={sp.label}
                      type="button"
                      onClick={() => {
                        const nextSettings: AppSettings = {
                          ...settings,
                          voiceRate: sp.rate,
                        };
                        onUpdateSettings(nextSettings);
                        speakVoiceSample(nextSettings);
                      }}
                      className="px-3 py-1 rounded-lg text-xs font-semibold"
                      style={{
                        backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        boxShadow: active ? 'var(--shadow-card)' : 'none',
                      }}
                    >
                      {sp.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Model Selection */}
          <div
            className="pt-6 border-t space-y-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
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

          {/* Letterboard Visual Prompts & Progress Tracking */}
          <div
            className="pt-6 border-t space-y-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              Letterboard Visual Prompts &amp; Progress
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Visual Prompt Level
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Guides the next letter on the board and can fade over time
                </div>
              </div>
              <div
                className="inline-flex rounded-xl p-1 border shrink-0"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {PROMPT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, visualPromptLevel: opt.id })
                    }
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                    style={{
                      backgroundColor:
                        currentPromptLevel === opt.id ? 'var(--bg-surface)' : 'transparent',
                      color:
                        currentPromptLevel === opt.id
                          ? 'var(--text-primary)'
                          : 'var(--text-secondary)',
                      boxShadow:
                        currentPromptLevel === opt.id ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Auto-Fade Visual Prompts
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Steps prompts down gently after accurate spelling
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoFadeOn}
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    autoFadeVisualPrompts: !autoFadeOn,
                  })
                }
                className="w-11 h-6 rounded-full p-0.5 transition-colors shrink-0"
                style={{
                  backgroundColor: autoFadeOn ? 'var(--accent)' : 'var(--border-strong)',
                }}
              >
                <span
                  className="block w-5 h-5 rounded-full bg-white transition-transform"
                  style={{
                    transform: autoFadeOn ? 'translateX(20px)' : 'translateX(0)',
                  }}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Auto-Save Progress to Google Drive
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Updates your progress spreadsheet after each finished lesson
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoSaveDriveOn}
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    autoSaveDriveProgress: !autoSaveDriveOn,
                  })
                }
                className="w-11 h-6 rounded-full p-0.5 transition-colors shrink-0"
                style={{
                  backgroundColor: autoSaveDriveOn
                    ? 'var(--accent)'
                    : 'var(--border-strong)',
                }}
              >
                <span
                  className="block w-5 h-5 rounded-full bg-white transition-transform"
                  style={{
                    transform: autoSaveDriveOn ? 'translateX(20px)' : 'translateX(0)',
                  }}
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
