import type { AppSettings, VoiceStyle } from '../../shared/types';

export interface VoiceStylePreset {
  id: VoiceStyle;
  label: string;
  shortLabel: string;
  category: 'Human' | 'Robotic';
  description: string;
}

export const VOICE_STYLE_PRESETS: VoiceStylePreset[] = [
  {
    id: 'human_warm',
    label: 'Human · Warm',
    shortLabel: 'Human (Warm)',
    category: 'Human',
    description: 'Warm, natural human-sounding voice',
  },
  {
    id: 'human_calm',
    label: 'Human · Deep',
    shortLabel: 'Human (Deep)',
    category: 'Human',
    description: 'Calm, deeper natural human voice',
  },
  {
    id: 'classic',
    label: 'Clear · Standard',
    shortLabel: 'Standard',
    category: 'Robotic',
    description: 'Crisp, steady standard computer voice',
  },
  {
    id: 'robotic',
    label: 'Robotic · Synthetic',
    shortLabel: 'Robotic',
    category: 'Robotic',
    description: 'Classic flat, predictable synthetic voice',
  },
];

export const VOICE_SPEED_PRESETS: { label: string; rate: number }[] = [
  { label: 'Slow', rate: 0.82 },
  { label: 'Normal', rate: 1.0 },
  { label: 'Brisk', rate: 1.15 },
];

export function formatVoiceStyleLabel(style?: VoiceStyle): string {
  const found = VOICE_STYLE_PRESETS.find((p) => p.id === style);
  return found ? found.label : 'Human · Warm';
}

export function formatVoiceShortLabel(style?: VoiceStyle): string {
  const found = VOICE_STYLE_PRESETS.find((p) => p.id === style);
  return found ? found.shortLabel : 'Human (Warm)';
}

export type VoiceGroup = 'human' | 'robotic';

const NATURAL_VOICE_RE =
  /natural|neural|online|premium|enhanced|siri|google|aria|jenny|ava|allison|samantha|karen|moira|zoe|tessa|serena|martha|guy|andrew|daniel|alex|aaron|arthur|oliver|ryan|brian|christopher|emma|sonia/i;

const ROBOTIC_VOICE_RE =
  /fred|zarvox|trinoids|albert|bad news|good news|bahh|bells|boing|bubbles|cellos|deranged|hysterical|organ|whisper|espeak|compact|robot|synth|eloquence|reed|shelley|grandma|grandpa|eddy|flo|sandy/i;

const FEMALE_HINT_RE =
  /female|aria|jenny|ava|allison|samantha|karen|moira|zoe|tessa|serena|martha|emma|sonia|zira|victoria|susan|hazel|catherine|fiona|kate|sara|google us english$/i;

const MALE_HINT_RE =
  /male|guy|andrew|daniel|alex|aaron|arthur|oliver|ryan|brian|christopher|david|mark|george|james|fred|tom|lee|gordon|rishi/i;

export function classifyVoiceGroup(voice: SpeechSynthesisVoice): VoiceGroup {
  const name = voice.name || '';
  if (ROBOTIC_VOICE_RE.test(name)) return 'robotic';
  if (NATURAL_VOICE_RE.test(name) || !voice.localService) return 'human';
  return 'robotic';
}

export function getEnglishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const all = window.speechSynthesis.getVoices() || [];
  const english = all.filter((v) => /^en\b/i.test(v.lang || ''));
  return english.length > 0 ? english : all;
}

export function getGroupedEnglishVoices(): {
  human: SpeechSynthesisVoice[];
  robotic: SpeechSynthesisVoice[];
} {
  const voices = getEnglishVoices();
  const human: SpeechSynthesisVoice[] = [];
  const robotic: SpeechSynthesisVoice[] = [];
  for (const v of voices) {
    if (classifyVoiceGroup(v) === 'human') human.push(v);
    else robotic.push(v);
  }
  const sortFn = (a: SpeechSynthesisVoice, b: SpeechSynthesisVoice) =>
    a.name.localeCompare(b.name);
  human.sort(sortFn);
  robotic.sort(sortFn);
  return { human, robotic };
}

export function subscribeVoicesChanged(callback: () => void): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return () => {};
  }
  const synth = window.speechSynthesis;
  const handler = () => callback();
  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', handler);
    return () => synth.removeEventListener('voiceschanged', handler);
  }
  const prev = synth.onvoiceschanged;
  synth.onvoiceschanged = handler;
  return () => {
    if (synth.onvoiceschanged === handler) {
      synth.onvoiceschanged = prev ?? null;
    }
  };
}

function scoreVoiceForStyle(voice: SpeechSynthesisVoice, style: VoiceStyle): number {
  const name = voice.name || '';
  const lang = (voice.lang || '').toLowerCase();
  let score = 0;

  if (lang.startsWith('en-us')) score += 12;
  else if (lang.startsWith('en-gb') || lang.startsWith('en-au') || lang.startsWith('en-ca')) {
    score += 8;
  } else if (lang.startsWith('en')) {
    score += 4;
  }

  const isNatural = NATURAL_VOICE_RE.test(name);
  const isRobotic = ROBOTIC_VOICE_RE.test(name);
  const isFemale = FEMALE_HINT_RE.test(name);
  const isMale = MALE_HINT_RE.test(name);

  if (style === 'human_warm') {
    if (isNatural) score += 35;
    if (/natural|neural|enhanced|premium|siri/i.test(name)) score += 20;
    if (/google us english/i.test(name)) score += 25;
    if (!voice.localService) score += 12;
    if (isFemale) score += 18;
    if (isRobotic) score -= 50;
  } else if (style === 'human_calm') {
    if (isNatural) score += 35;
    if (/natural|neural|enhanced|premium|siri/i.test(name)) score += 20;
    if (/google uk english male/i.test(name)) score += 25;
    if (!voice.localService) score += 12;
    if (isMale) score += 24;
    if (isFemale) score -= 8;
    if (isRobotic) score -= 50;
  } else if (style === 'classic') {
    if (voice.localService) score += 25;
    if (/david|zira|victoria|desktop|compact|chrome os/i.test(name)) score += 22;
    if (isRobotic) score -= 10;
    if (/natural|neural|online/i.test(name)) score -= 15;
  } else if (style === 'robotic') {
    if (/fred|zarvox|espeak|eloquence|reed|compact/i.test(name)) score += 50;
    else if (isRobotic) score += 35;
    if (voice.localService) score += 18;
    if (/natural|neural|online|siri|google/i.test(name)) score -= 25;
  }

  return score;
}

export interface ResolvedVoiceConfig {
  voice: SpeechSynthesisVoice | null;
  pitch: number;
  rateMultiplier: number;
  style: VoiceStyle;
  displayLabel: string;
}

export function resolveVoiceConfig(
  settings?: Partial<AppSettings>
): ResolvedVoiceConfig {
  const style: VoiceStyle = settings?.voiceStyle ?? 'human_warm';
  const voices = getEnglishVoices();

  // Explicit user-selected device voice takes priority when available
  if (settings?.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === settings.voiceURI);
    if (exact) {
      const pitch = style === 'robotic' ? 0.78 : style === 'human_calm' ? 0.94 : 1.0;
      return {
        voice: exact,
        pitch,
        rateMultiplier: style === 'robotic' ? 1.03 : 1.0,
        style,
        displayLabel: `${formatVoiceShortLabel(style)} (${exact.name})`,
      };
    }
  }

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;
  for (const v of voices) {
    const sc = scoreVoiceForStyle(v, style);
    if (sc > bestScore) {
      bestScore = sc;
      bestVoice = v;
    }
  }

  // Distinct pitch & cadence tuning so Human vs. Robotic always sounds noticeably different
  let pitch = 1.0;
  let rateMultiplier = 1.0;
  if (style === 'human_warm') {
    pitch = 1.02;
    rateMultiplier = 0.98;
  } else if (style === 'human_calm') {
    pitch = bestVoice && MALE_HINT_RE.test(bestVoice.name) ? 0.96 : 0.84;
    rateMultiplier = 0.94;
  } else if (style === 'classic') {
    pitch = 1.0;
    rateMultiplier = 1.02;
  } else if (style === 'robotic') {
    const alreadyRobotic = Boolean(bestVoice && ROBOTIC_VOICE_RE.test(bestVoice.name));
    pitch = alreadyRobotic ? 0.92 : 0.68;
    rateMultiplier = 1.06;
  }

  return {
    voice: bestVoice,
    pitch,
    rateMultiplier,
    style,
    displayLabel: bestVoice
      ? `${formatVoiceShortLabel(style)} · ${bestVoice.name}`
      : formatVoiceShortLabel(style),
  };
}

export function stopSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakWithSettings(
  text: string,
  settings?: Partial<AppSettings>,
  options?: {
    baseRate?: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const clean = text.trim();
  if (!clean) return;

  const resolved = resolveVoiceConfig(settings);
  const userRate =
    typeof settings?.voiceRate === 'number' && Number.isFinite(settings.voiceRate)
      ? settings.voiceRate
      : 1.0;
  const baseRate = options?.baseRate ?? 0.96;
  const finalRate = Math.min(1.5, Math.max(0.65, baseRate * userRate * resolved.rateMultiplier));

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  if (resolved.voice) {
    utterance.voice = resolved.voice;
    utterance.lang = resolved.voice.lang;
  }
  utterance.rate = finalRate;
  utterance.pitch = resolved.pitch;
  if (options?.onEnd) utterance.onend = options.onEnd;
  if (options?.onError) utterance.onerror = options.onError;

  window.speechSynthesis.speak(utterance);
}

export function speakVoiceSample(settings?: Partial<AppSettings>): void {
  speakWithSettings('A, B, C. Hello! Ready for our lesson together.', settings, {
    baseRate: 0.96,
  });
}
