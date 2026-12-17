import React, { useRef } from 'react';
import { Volume2, VolumeX, RotateCcw, Lightbulb, Eye, EyeOff, Sparkles, Delete } from 'lucide-react';
import type { VisualPromptLevel, VoiceStyle } from '../../shared/types';
import { VOICE_STYLE_PRESETS } from '../lib/speech';

export type SpellboardLayout = 'az' | 'three' | 'qwerty' | 'numbers';
export type ThreeBoardPage = 0 | 1 | 2;

export interface SpellKeyDef {
  id: string;
  label: string;
  subLabel?: string;
  spokenLabel: string;
  action: 'char' | 'space' | 'backspace' | 'hint' | 'check' | 'clear' | 'speak' | 'toggle_numbers';
  value?: string;
  /** Relative column flex weight */
  span?: number;
}

const charKey = (ch: string, spoken?: string): SpellKeyDef => ({
  id: `k-${ch}`,
  label: ch,
  spokenLabel: spoken ?? ch.toLowerCase(),
  action: 'char',
  value: ch,
});

/**
 * Classic 5-row A–Z high-contrast board layout:
 * Rows 0–3: 5 wide-spaced letters (A–E, F–J, K–O, P–T) + right column (X delete, ', !, ?)
 * Row 4: U V W X Y Z + DONE
 * Row 5: # (numbers), . (period), SPACE, Speak (speaker icon), HINT
 */
const AZ_ROWS: SpellKeyDef[][] = [
  [
    charKey('A'),
    charKey('B'),
    charKey('C'),
    charKey('D'),
    charKey('E'),
    {
      id: 'k-back',
      label: 'X',
      subLabel: 'DEL',
      spokenLabel: 'delete',
      action: 'backspace',
    },
  ],
  [
    charKey('F'),
    charKey('G'),
    charKey('H'),
    charKey('I'),
    charKey('J'),
    charKey("'", 'apostrophe'),
  ],
  [
    charKey('K'),
    charKey('L'),
    charKey('M'),
    charKey('N'),
    charKey('O'),
    charKey('!', 'exclamation mark'),
  ],
  [
    charKey('P'),
    charKey('Q'),
    charKey('R'),
    charKey('S'),
    charKey('T'),
    charKey('?', 'question mark'),
  ],
  [
    charKey('U'),
    charKey('V'),
    charKey('W'),
    charKey('X'),
    charKey('Y'),
    charKey('Z'),
    {
      id: 'k-check',
      label: 'DONE',
      spokenLabel: 'done',
      action: 'check',
    },
  ],
  [
    {
      id: 'k-num',
      label: '#',
      spokenLabel: 'numbers',
      action: 'toggle_numbers',
    },
    charKey('.', 'period'),
    {
      id: 'k-space',
      label: 'SPACE',
      spokenLabel: 'space',
      action: 'space',
      span: 2.4,
    },
    {
      id: 'k-speak',
      label: 'SPEAK',
      spokenLabel: 'speak sentence',
      action: 'speak',
      span: 1.3,
    },
    {
      id: 'k-hint',
      label: 'HINT',
      spokenLabel: 'hint',
      action: 'hint',
      span: 1.1,
    },
  ],
];

const THREE_BOARD_PAGES: SpellKeyDef[][][] = [
  // Board 1: A - I
  [
    ['A', 'B', 'C'].map((c) => charKey(c)),
    ['D', 'E', 'F'].map((c) => charKey(c)),
    ['G', 'H', 'I'].map((c) => charKey(c)),
    [
      { id: 'k-space', label: 'SPACE', spokenLabel: 'space', action: 'space' },
      { id: 'k-back', label: 'X', subLabel: 'DEL', spokenLabel: 'delete', action: 'backspace' },
      { id: 'k-speak', label: 'SPEAK', spokenLabel: 'speak sentence', action: 'speak' },
      { id: 'k-check', label: 'DONE', spokenLabel: 'done', action: 'check' },
    ],
  ],
  // Board 2: J - R
  [
    ['J', 'K', 'L'].map((c) => charKey(c)),
    ['M', 'N', 'O'].map((c) => charKey(c)),
    ['P', 'Q', 'R'].map((c) => charKey(c)),
    [
      { id: 'k-space', label: 'SPACE', spokenLabel: 'space', action: 'space' },
      { id: 'k-back', label: 'X', subLabel: 'DEL', spokenLabel: 'delete', action: 'backspace' },
      { id: 'k-speak', label: 'SPEAK', spokenLabel: 'speak sentence', action: 'speak' },
      { id: 'k-check', label: 'DONE', spokenLabel: 'done', action: 'check' },
    ],
  ],
  // Board 3: S - Z
  [
    ['S', 'T', 'U'].map((c) => charKey(c)),
    ['V', 'W', 'X'].map((c) => charKey(c)),
    [
      charKey('Y'),
      charKey('Z'),
      { id: 'k-hint', label: 'HINT', spokenLabel: 'hint', action: 'hint' },
    ],
    [
      { id: 'k-space', label: 'SPACE', spokenLabel: 'space', action: 'space' },
      { id: 'k-back', label: 'X', subLabel: 'DEL', spokenLabel: 'delete', action: 'backspace' },
      { id: 'k-speak', label: 'SPEAK', spokenLabel: 'speak sentence', action: 'speak' },
      { id: 'k-check', label: 'DONE', spokenLabel: 'done', action: 'check' },
    ],
  ],
];

const QWERTY_ROWS: SpellKeyDef[][] = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'].map((c) => charKey(c)),
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'].map((c) => charKey(c)),
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'].map((c) => charKey(c)),
  [
    { id: 'k-num', label: '#', spokenLabel: 'numbers', action: 'toggle_numbers' },
    { id: 'k-space', label: 'SPACE', spokenLabel: 'space', action: 'space', span: 2.2 },
    { id: 'k-back', label: 'X', subLabel: 'DEL', spokenLabel: 'delete', action: 'backspace' },
    { id: 'k-speak', label: 'SPEAK', spokenLabel: 'speak sentence', action: 'speak' },
    { id: 'k-check', label: 'DONE', spokenLabel: 'done', action: 'check' },
  ],
];

const NUMBERS_ROWS: SpellKeyDef[][] = [
  [charKey('1', '1'), charKey('2', '2'), charKey('3', '3'), charKey('+', 'plus')],
  [charKey('4', '4'), charKey('5', '5'), charKey('6', '6'), charKey('-', 'minus')],
  [charKey('7', '7'), charKey('8', '8'), charKey('9', '9'), charKey('.', 'point')],
  [
    { id: 'k-num', label: 'A–Z', spokenLabel: 'letters', action: 'toggle_numbers' },
    charKey('0', '0'),
    { id: 'k-back', label: 'X', subLabel: 'DEL', spokenLabel: 'delete', action: 'backspace' },
    { id: 'k-check', label: 'DONE', spokenLabel: 'done', action: 'check' },
  ],
];

export function getSpellboardRows(
  layout: SpellboardLayout,
  threeBoardPage: ThreeBoardPage
): SpellKeyDef[][] {
  if (layout === 'three') return THREE_BOARD_PAGES[threeBoardPage];
  if (layout === 'qwerty') return QWERTY_ROWS;
  if (layout === 'numbers') return NUMBERS_ROWS;
  return AZ_ROWS;
}

export function normalizeSpellText(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9.'!?\-+\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkSpelledAnswer(
  spelled: string,
  targetAnswer: string,
  acceptedAnswers?: string[],
  isOpenEnded?: boolean
): boolean {
  const norm = normalizeSpellText(spelled);
  if (!norm) return false;
  if (isOpenEnded) {
    return norm.replace(/\s/g, '').length >= 2;
  }
  const stripPunct = (s: string) => s.replace(/[.!?']/g, '').trim();
  const cleanNorm = stripPunct(norm);
  const compactInput = cleanNorm.replace(/\s+/g, '');

  const candidates = [targetAnswer, ...(acceptedAnswers || [])]
    .map((c) => stripPunct(normalizeSpellText(c)))
    .filter(Boolean);

  return candidates.some((cand) => {
    if (cleanNorm === cand) return true;
    const compactCand = cand.replace(/\s+/g, '');
    if (compactInput === compactCand) return true;
    if (
      compactCand.length >= 4 &&
      (compactInput === `${compactCand}S` || `${compactInput}S` === compactCand)
    ) {
      return true;
    }
    return false;
  });
}

function buildNormalizedCandidates(
  targetAnswer: string,
  acceptedAnswers?: string[]
): string[] {
  const stripPunct = (s: string) => s.replace(/[.!?']/g, '').replace(/\s+/g, ' ').trim();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [targetAnswer, ...(acceptedAnswers || [])]) {
    const clean = stripPunct(normalizeSpellText(raw));
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Computes the next expected key ('A'..'Z', '0'..'9', ' ', 'DONE', or 'BACKSPACE')
 * for motor-planning visual prompts. Returns null for open-ended questions.
 */
export function getExpectedNextKey(
  draft: string,
  targetAnswer: string,
  acceptedAnswers?: string[],
  isOpenEnded?: boolean
): string | null {
  if (isOpenEnded) return null;
  const candidates = buildNormalizedCandidates(targetAnswer, acceptedAnswers);
  if (candidates.length === 0) return null;

  const current = draft
    .toUpperCase()
    .replace(/[.!?']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^\s+/, '');

  if (!current) {
    return candidates[0][0] ?? null;
  }

  for (const cand of candidates) {
    if (current === cand) {
      return 'DONE';
    }
    if (cand.startsWith(current)) {
      return cand[current.length] ?? 'DONE';
    }
  }

  // Current prefix diverged from every accepted answer -> gently guide to delete
  return 'BACKSPACE';
}

/**
 * Evaluates whether a newly poked character moves toward any accepted answer
 * ('accurate'), misses the target letter ('mispoke'), or is open-ended ('neutral').
 */
export function evaluateKeyPoke(
  previousDraft: string,
  pokedChar: string,
  targetAnswer: string,
  acceptedAnswers?: string[],
  isOpenEnded?: boolean
): 'accurate' | 'mispoke' | 'neutral' {
  if (isOpenEnded) return 'neutral';
  const candidates = buildNormalizedCandidates(targetAnswer, acceptedAnswers);
  if (candidates.length === 0) return 'neutral';

  const nextClean = `${previousDraft}${pokedChar}`
    .toUpperCase()
    .replace(/[.!?']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^\s+/, '');

  if (!nextClean) return 'neutral';

  const matchesPrefix = candidates.some(
    (cand) => cand.startsWith(nextClean) || nextClean === cand
  );
  return matchesPrefix ? 'accurate' : 'mispoke';
}

export function fadePromptLevelDown(level: VisualPromptLevel): VisualPromptLevel {
  if (level === 'full') return 'medium';
  if (level === 'medium') return 'subtle';
  if (level === 'subtle') return 'off';
  return 'off';
}

function keyMatchesTarget(keyDef: SpellKeyDef, targetKey: string | null | undefined): boolean {
  if (!targetKey) return false;
  if (targetKey === 'BACKSPACE') return keyDef.action === 'backspace';
  if (targetKey === 'DONE') return keyDef.action === 'check';
  if (targetKey === ' ') return keyDef.action === 'space';
  return keyDef.action === 'char' && keyDef.value === targetKey;
}

function getTargetThreeBoardPage(targetKey: string | null | undefined): ThreeBoardPage | null {
  if (!targetKey || targetKey.length !== 1) return null;
  const code = targetKey.charCodeAt(0);
  if (code >= 65 && code <= 73) return 0; // A-I
  if (code >= 74 && code <= 82) return 1; // J-R
  if (code >= 83 && code <= 90) return 2; // S-Z
  return null;
}

const PROMPT_LEVEL_OPTIONS: { id: VisualPromptLevel; label: string; shortDesc: string }[] = [
  { id: 'full', label: 'Full', shortDesc: 'Bright glow & dimmed others' },
  { id: 'medium', label: 'Medium', shortDesc: 'Soft glow on next letter' },
  { id: 'subtle', label: 'Subtle', shortDesc: 'Gentle row highlight only' },
  { id: 'off', label: 'Off', shortDesc: 'No visual prompts' },
];

interface SpellboardPanelProps {
  layout: SpellboardLayout;
  threeBoardPage: ThreeBoardPage;
  onChangeLayout: (layout: SpellboardLayout) => void;
  onChangeThreeBoardPage: (page: ThreeBoardPage) => void;
  talkingEnabled: boolean;
  onToggleTalking: () => void;
  voiceStyle: VoiceStyle;
  onChangeVoiceStyle: (style: VoiceStyle) => void;
  visualPromptLevel: VisualPromptLevel;
  autoFadeVisualPrompts: boolean;
  targetNextKey?: string | null;
  onChangeVisualPromptLevel: (level: VisualPromptLevel) => void;
  onToggleAutoFade: () => void;
  questionFontScale: number;
  spelledText: string;
  /** Target word shown as guided letter slots for "spell" warm-ups */
  guidedTargetWord?: string;
  isOpenEnded?: boolean;
  isChecked: boolean;
  isCorrect: boolean;
  isBoardFocused: boolean;
  focusedRow: number;
  focusedCol: number;
  lastPressedKeyId: string | null;
  onHoverKey: (row: number, col: number) => void;
  onTriggerKey: (key: SpellKeyDef) => void;
  onSpeakTyped: () => void;
  onClearText: () => void;
}

export const SpellboardPanel: React.FC<SpellboardPanelProps> = ({
  layout,
  threeBoardPage,
  onChangeLayout,
  onChangeThreeBoardPage,
  talkingEnabled,
  onToggleTalking,
  voiceStyle,
  onChangeVoiceStyle,
  visualPromptLevel,
  autoFadeVisualPrompts,
  targetNextKey,
  onChangeVisualPromptLevel,
  onToggleAutoFade,
  questionFontScale,
  spelledText,
  guidedTargetWord,
  isOpenEnded,
  isChecked,
  isCorrect,
  isBoardFocused,
  focusedRow,
  focusedCol,
  lastPressedKeyId,
  onHoverKey,
  onTriggerKey,
  onSpeakTyped,
  onClearText,
}) => {
  const rows = getSpellboardRows(layout, threeBoardPage);
  const cleanTarget = guidedTargetWord ? normalizeSpellText(guidedTargetWord) : '';
  const cleanSpelled = normalizeSpellText(spelledText);
  const scaleFactor = Math.min(1.25, Math.max(0.85, questionFontScale));
  const lastActivePromptRef = useRef<VisualPromptLevel>(
    visualPromptLevel === 'off' ? 'medium' : visualPromptLevel
  );

  if (visualPromptLevel !== 'off') {
    lastActivePromptRef.current = visualPromptLevel;
  }

  const promptsActive = visualPromptLevel !== 'off' && Boolean(targetNextKey) && !isChecked;
  const targetThreePage =
    promptsActive && layout === 'three' ? getTargetThreeBoardPage(targetNextKey) : null;

  const handleQuickTogglePrompts = () => {
    if (visualPromptLevel === 'off') {
      onChangeVisualPromptLevel(lastActivePromptRef.current || 'medium');
    } else {
      lastActivePromptRef.current = visualPromptLevel;
      onChangeVisualPromptLevel('off');
    }
  };

  const borderTint = isChecked
    ? isCorrect
      ? 'var(--correct-border)'
      : 'var(--wrong-border)'
    : 'var(--border-strong)';

  const trayBg = isChecked
    ? isCorrect
      ? 'var(--correct-bg)'
      : 'var(--wrong-bg)'
    : 'var(--bg-card)';

  return (
    <div className="flex flex-col min-h-0 h-full justify-center gap-2.5">
      {/* Top Toolbar Row 1: Board Layout Switcher + Voice Picker + Talking Board Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded-xl p-1 border"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
          role="tablist"
          aria-label="Letterboard layout"
        >
          {(
            [
              { id: 'az', label: 'A–Z Board' },
              { id: 'three', label: '3-Board' },
              { id: 'qwerty', label: 'QWERTY' },
              { id: 'numbers', label: '123' },
            ] as { id: SpellboardLayout; label: string }[]
          ).map((tab) => {
            const active = layout === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeLayout(tab.id)}
                className="px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                  color: active ? 'var(--accent-ink)' : 'var(--text-secondary)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {layout === 'three' && (
            <div className="inline-flex items-center gap-1">
              {(
                [
                  { page: 0 as ThreeBoardPage, label: 'A–I' },
                  { page: 1 as ThreeBoardPage, label: 'J–R' },
                  { page: 2 as ThreeBoardPage, label: 'S–Z' },
                ]
              ).map((b) => {
                const active = threeBoardPage === b.page;
                const isPromptedPage = targetThreePage === b.page && !active;
                return (
                  <button
                    key={b.page}
                    type="button"
                    onClick={() => onChangeThreeBoardPage(b.page)}
                    className="px-2.5 py-1 rounded-lg border-2 text-xs font-extrabold transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--accent)'
                        : isPromptedPage
                          ? 'rgba(251, 191, 36, 0.16)'
                          : 'var(--bg-surface)',
                      borderColor: active
                        ? 'var(--accent)'
                        : isPromptedPage
                          ? '#f59e0b'
                          : 'var(--border-subtle)',
                      color: active ? '#ffffff' : 'var(--text-primary)',
                    }}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick Voice Style Switcher (Human vs. Robotic) */}
          <select
            aria-label="Voice style"
            title="Switch between human-sounding and robotic voices"
            value={voiceStyle}
            onChange={(e) => onChangeVoiceStyle(e.target.value as VoiceStyle)}
            className="h-8 px-2.5 rounded-xl border text-xs font-bold cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {VOICE_STYLE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                Voice: {preset.label}
              </option>
            ))}
          </select>

          {/* Talking Letterboard Toggle (ON by default) */}
          <button
            type="button"
            onClick={onToggleTalking}
            aria-pressed={talkingEnabled}
            title="Speak each letter aloud as you move and select"
            className="h-8 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            style={{
              backgroundColor: talkingEnabled
                ? 'var(--accent-soft)'
                : 'var(--bg-surface)',
              borderColor: talkingEnabled
                ? 'var(--accent-soft-border)'
                : 'var(--border-subtle)',
              color: talkingEnabled ? 'var(--accent-ink)' : 'var(--text-muted)',
            }}
          >
            {talkingEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span>{talkingEnabled ? 'Talking On' : 'Muted'}</span>
          </button>
        </div>
      </div>

      {/* Top Toolbar Row 2: Visual Prompts Toggle, Fading Ladder & Auto-Fade */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleQuickTogglePrompts}
            aria-pressed={visualPromptLevel !== 'off'}
            title="Turn visual motor-planning prompts on or off"
            className="h-7 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            style={{
              backgroundColor:
                visualPromptLevel !== 'off'
                  ? 'rgba(245, 158, 11, 0.14)'
                  : 'var(--bg-surface)',
              borderColor:
                visualPromptLevel !== 'off'
                  ? 'rgba(245, 158, 11, 0.5)'
                  : 'var(--border-subtle)',
              color:
                visualPromptLevel !== 'off' ? '#b45309' : 'var(--text-muted)',
            }}
          >
            {visualPromptLevel !== 'off' ? <Eye size={13} /> : <EyeOff size={13} />}
            <span>
              {visualPromptLevel !== 'off' ? 'Visual Prompts On' : 'Visual Prompts Off'}
            </span>
          </button>

          <div
            className="inline-flex rounded-lg p-0.5 border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
            role="radiogroup"
            aria-label="Visual prompt fading level"
          >
            {PROMPT_LEVEL_OPTIONS.map((opt) => {
              const active = visualPromptLevel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={opt.shortDesc}
                  onClick={() => onChangeVisualPromptLevel(opt.id)}
                  className="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors"
                  style={{
                    backgroundColor: active
                      ? opt.id === 'off'
                        ? 'var(--bg-card)'
                        : 'rgba(245, 158, 11, 0.22)'
                      : 'transparent',
                    color: active
                      ? opt.id === 'off'
                        ? 'var(--text-primary)'
                        : '#b45309'
                      : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleAutoFade}
          aria-pressed={autoFadeVisualPrompts}
          title="Automatically fades visual prompts down after accurate questions"
          className="h-7 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
          style={{
            backgroundColor: autoFadeVisualPrompts
              ? 'var(--accent-soft)'
              : 'var(--bg-surface)',
            borderColor: autoFadeVisualPrompts
              ? 'var(--accent-soft-border)'
              : 'var(--border-subtle)',
            color: autoFadeVisualPrompts ? 'var(--accent-ink)' : 'var(--text-muted)',
          }}
        >
          <Sparkles size={12} />
          <span>Auto-Fade {autoFadeVisualPrompts ? 'On' : 'Off'}</span>
        </button>
      </div>

      {/* Spelled Words / Sentence Bar with Prominent Speaker Icon */}
      <div
        className="rounded-2xl border-2 px-4 sm:px-5 py-2.5 min-h-[68px] flex items-center justify-between gap-3 transition-colors"
        style={{
          backgroundColor: trayBg,
          borderColor: borderTint,
        }}
        aria-live="polite"
      >
        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
          {cleanTarget ? (
            cleanTarget.split('').map((targetChar, i) => {
              if (targetChar === ' ') {
                return <span key={i} className="w-4 inline-block" />;
              }
              const typedChar = spelledText.toUpperCase()[i] || '';
              const isMatch = typedChar === targetChar;
              const isNextSlot = i === spelledText.length;

              return (
                <span
                  key={i}
                  className="w-10 h-11 sm:w-12 sm:h-12 rounded-xl border-2 flex items-center justify-center font-extrabold text-2xl sm:text-3xl transition-colors"
                  style={{
                    backgroundColor: typedChar
                      ? isMatch
                        ? 'var(--correct-bg)'
                        : 'var(--wrong-bg)'
                      : 'var(--bg-surface)',
                    borderColor: isNextSlot
                      ? 'var(--accent)'
                      : typedChar
                        ? isMatch
                          ? 'var(--correct-border)'
                          : 'var(--wrong-border)'
                        : 'var(--border-strong)',
                    color: typedChar
                      ? isMatch
                        ? 'var(--correct)'
                        : 'var(--wrong)'
                      : 'var(--text-muted)',
                  }}
                >
                  {typedChar || '·'}
                </span>
              );
            })
          ) : spelledText.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="font-extrabold tracking-[0.14em] uppercase break-words"
                style={{
                  color: isChecked
                    ? isCorrect
                      ? 'var(--correct)'
                      : 'var(--wrong)'
                    : 'var(--text-primary)',
                  fontSize: `calc(clamp(1.45rem, 2.4vw, 2.15rem) * ${scaleFactor})`,
                  lineHeight: 1.25,
                }}
              >
                {spelledText.toUpperCase()}
              </span>
              {!isChecked && (
                <span
                  className="inline-block w-1 h-8 rounded-full animate-pulse"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
            </div>
          ) : (
            <span
              className="text-base sm:text-lg font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {isOpenEnded
                ? 'Spell your words on the board below…'
                : 'Use arrow keys + Enter, or tap a letter…'}
            </span>
          )}
        </div>

        {/* Prominent Text-to-Speech Speaker Icon Button + Clear */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={cleanSpelled.length === 0}
            onClick={onSpeakTyped}
            aria-label="Speak typed words aloud"
            title="Hear everything you typed"
            className="h-11 px-3.5 rounded-xl border-2 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor:
                cleanSpelled.length > 0 ? 'var(--accent)' : 'var(--bg-surface)',
              borderColor:
                cleanSpelled.length > 0 ? 'var(--accent)' : 'var(--border-subtle)',
              color: cleanSpelled.length > 0 ? '#ffffff' : 'var(--text-muted)',
            }}
          >
            <Volume2 size={22} strokeWidth={2.4} />
            <span className="hidden sm:inline">Speak</span>
          </button>

          {spelledText.length > 0 && (
            <button
              type="button"
              onClick={onClearText}
              aria-label="Clear typed words"
              title="Clear"
              className="w-11 h-11 rounded-xl border-2 flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <RotateCcw size={18} />
            </button>
          )}
        </div>
      </div>

      {/* High-Contrast Matte Black Letterboard with Wide Spacing, Large White Letters & Fadable Visual Prompts */}
      <div
        className="flex-1 min-h-0 rounded-3xl border-[4px] px-4 py-3.5 sm:px-7 sm:py-5 flex flex-col justify-between gap-2 sm:gap-3.5 select-none"
        style={{
          backgroundColor: '#111115',
          borderColor: '#e5e5ec',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.22)',
        }}
        role="grid"
        aria-label="High-contrast talking letterboard"
      >
        {rows.map((rowKeys, rIdx) => {
          const isBottomUtilityRow = layout === 'az' && rIdx === rows.length - 1;
          const rowHasTarget =
            promptsActive && rowKeys.some((k) => keyMatchesTarget(k, targetNextKey));
          const isSubtleRowHighlight =
            promptsActive && visualPromptLevel === 'subtle' && rowHasTarget;

          return (
            <div
              key={rIdx}
              role="row"
              data-prompt-row={isSubtleRowHighlight ? 'true' : undefined}
              className={`flex-1 min-h-0 flex items-stretch justify-between rounded-2xl transition-colors ${
                layout === 'qwerty'
                  ? 'gap-2 sm:gap-3'
                  : 'gap-3 sm:gap-5 lg:gap-6'
              } ${isBottomUtilityRow ? 'pt-2 border-t border-white/15' : ''}`}
              style={
                isSubtleRowHighlight
                  ? {
                      backgroundColor: 'rgba(251, 191, 36, 0.08)',
                      boxShadow: 'inset 4px 0 0 #fbbf24',
                      paddingLeft: '6px',
                      paddingRight: '6px',
                    }
                  : undefined
              }
            >
              {rowKeys.map((keyDef, cIdx) => {
                const isFocused =
                  isBoardFocused && focusedRow === rIdx && focusedCol === cIdx;
                const isJustPressed = lastPressedKeyId === keyDef.id;
                const isTargetKey = promptsActive && keyMatchesTarget(keyDef, targetNextKey);
                const isFullPromptTarget = isTargetKey && visualPromptLevel === 'full';
                const isMediumPromptTarget = isTargetKey && visualPromptLevel === 'medium';
                const isDimmedByFullPrompt =
                  promptsActive &&
                  visualPromptLevel === 'full' &&
                  !isTargetKey &&
                  !isFocused;

                const isDone = keyDef.action === 'check';
                const isSpeak = keyDef.action === 'speak';
                const isHint = keyDef.action === 'hint';
                const isSpace = keyDef.action === 'space';
                const isNumbersToggle = keyDef.action === 'toggle_numbers';
                const isBackspace = keyDef.action === 'backspace';
                const isPunct =
                  keyDef.action === 'char' &&
                  ["'", '!', '?', '.', '+', '-'].includes(keyDef.label);

                const letterFontSize =
                  layout === 'three'
                    ? `calc(clamp(2.5rem, 4.6vw, 4.2rem) * ${scaleFactor})`
                    : layout === 'qwerty'
                      ? `calc(clamp(1.6rem, 2.7vw, 2.45rem) * ${scaleFactor})`
                      : layout === 'numbers'
                        ? `calc(clamp(2.4rem, 4.2vw, 3.8rem) * ${scaleFactor})`
                        : `calc(clamp(2.15rem, 3.8vw, 3.55rem) * ${scaleFactor})`;

                let customBg = 'transparent';
                let customBorder = 'transparent';
                let customColor = '#ffffff';
                let customShadow: string | undefined;

                if (isJustPressed) {
                  customBg = 'rgba(238, 76, 143, 0.36)';
                  customBorder = '#ff62a3';
                } else if (isFullPromptTarget) {
                  customBg = 'rgba(251, 191, 36, 0.28)';
                  customBorder = '#fbbf24';
                  customColor = '#fef08a';
                  customShadow = '0 0 24px rgba(251, 191, 36, 0.48)';
                } else if (isMediumPromptTarget) {
                  customBg = 'rgba(251, 191, 36, 0.12)';
                  customBorder = 'rgba(251, 191, 36, 0.85)';
                  customColor = '#fde68a';
                  customShadow = '0 0 14px rgba(251, 191, 36, 0.28)';
                } else if (isDone) {
                  customBg =
                    cleanSpelled.length > 0
                      ? 'rgba(238, 76, 143, 0.25)'
                      : 'rgba(255, 255, 255, 0.08)';
                  customBorder =
                    cleanSpelled.length > 0
                      ? '#ff62a3'
                      : 'rgba(255, 255, 255, 0.2)';
                  customColor = '#ffffff';
                } else if (isSpeak) {
                  customBg =
                    cleanSpelled.length > 0
                      ? 'rgba(238, 76, 143, 0.22)'
                      : 'rgba(255, 255, 255, 0.07)';
                  customBorder =
                    cleanSpelled.length > 0
                      ? 'rgba(255, 98, 163, 0.65)'
                      : 'rgba(255, 255, 255, 0.16)';
                  customColor =
                    cleanSpelled.length > 0 ? '#ffffff' : 'rgba(255, 255, 255, 0.55)';
                } else if (isSpace || isHint || isNumbersToggle) {
                  customBg = 'rgba(255, 255, 255, 0.07)';
                  customBorder = 'rgba(255, 255, 255, 0.16)';
                  customColor = isHint ? '#ff94c0' : '#f4f4f8';
                } else if (isBackspace) {
                  customColor = '#f4f4f8';
                } else if (isPunct) {
                  customColor = '#f0f0f5';
                }

                return (
                  <button
                    key={keyDef.id}
                    type="button"
                    role="gridcell"
                    data-focused={isFocused}
                    data-prompt-target={
                      isFullPromptTarget || isMediumPromptTarget ? visualPromptLevel : undefined
                    }
                    onMouseEnter={() => onHoverKey(rIdx, cIdx)}
                    onClick={() => {
                      onHoverKey(rIdx, cIdx);
                      onTriggerKey(keyDef);
                    }}
                    aria-label={keyDef.spokenLabel}
                    className="spellboard-tile rounded-2xl border-2 flex flex-col items-center justify-center min-h-[52px] sm:min-h-[62px] px-1 transition-all duration-150"
                    style={{
                      flex: keyDef.span ?? 1,
                      backgroundColor: customBg,
                      borderColor: customBorder,
                      color: customColor,
                      boxShadow: customShadow,
                      opacity: isDimmedByFullPrompt ? 0.36 : 1,
                      transform: isJustPressed
                        ? 'scale(0.94)'
                        : isFullPromptTarget
                          ? 'scale(1.04)'
                          : undefined,
                    }}
                  >
                    {isSpeak ? (
                      <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-extrabold tracking-wide">
                        <Volume2 size={22} strokeWidth={2.5} />
                        <span className="hidden sm:inline">SPEAK</span>
                      </span>
                    ) : isHint ? (
                      <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold tracking-wide">
                        <Lightbulb size={18} strokeWidth={2.4} />
                        <span className="hidden sm:inline">HINT</span>
                      </span>
                    ) : isDone ? (
                      <span className="text-base sm:text-xl font-extrabold tracking-wider">
                        DONE
                      </span>
                    ) : isSpace ? (
                      <span className="text-xs sm:text-base font-extrabold tracking-[0.22em]">
                        SPACE
                      </span>
                    ) : isNumbersToggle ? (
                      <span className="text-xl sm:text-2xl font-bold">
                        {keyDef.label}
                      </span>
                    ) : isBackspace ? (
                      <Delete
                        strokeWidth={2.2}
                        style={{
                          width: `calc(clamp(2.25rem, 3.8vw, 3.5rem) * ${scaleFactor})`,
                          height: `calc(clamp(2.25rem, 3.8vw, 3.5rem) * ${scaleFactor})`,
                        }}
                      />
                    ) : (
                      <span
                        className="font-semibold leading-none tracking-wide"
                        style={{ fontSize: letterFontSize }}
                      >
                        {keyDef.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};
