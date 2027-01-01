import type {
  AppSettings,
  ChoiceId,
  Question,
  QuestionChoice,
  TestDocument,
  VaryTestResponse,
} from '../../shared/types';
import { apiUrl } from './googleAuth';

const CHOICE_IDS: ChoiceId[] = ['A', 'B', 'C'];
export const MAX_MULTIPLE_CHOICES = 3;

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function normalizeChoiceText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function isAnchorLastChoice(text: string): boolean {
  const clean = normalizeChoiceText(text);
  return (
    /^(all|none)\s+of\s+the\s+above\b/.test(clean) ||
    /^both\s+[a-d]\s+and\s+[a-d]\b/.test(clean) ||
    /^neither\s+[a-d]\s+nor\s+[a-d]\b/.test(clean)
  );
}

function hasLetterCrossReference(choices: QuestionChoice[]): boolean {
  return choices.some((c) => /\b(both|neither)\s+[a-d]\s+(and|nor)\s+[a-d]\b/i.test(c.text));
}

function permuteIndices(n: number): number[][] {
  if (n <= 1) return [[0]];
  const result: number[][] = [];
  const used = new Array<boolean>(n).fill(false);
  const current: number[] = [];

  function backtrack() {
    if (current.length === n) {
      result.push([...current]);
      return;
    }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      current.push(i);
      backtrack();
      current.pop();
      used[i] = false;
    }
  }

  backtrack();
  return result;
}

function signatureOf(texts: string[]): string {
  return texts.map(normalizeChoiceText).join('\u0001');
}

export function getChoiceOrderSignature(choices: QuestionChoice[]): string[] {
  return choices.map((c) => c.text.trim());
}

/**
 * Ensures any multiple-choice question has at most 3 answer choices (A–C),
 * always keeping the correct answer plus up to 2 distractors.
 * When `randomizeDistractors` is true (Practice Mode), picks 2 distractors
 * randomly from available wrong options so practice rounds stay varied.
 */
export function limitQuestionToMaxChoices<T extends Question>(
  question: T,
  options?: { randomizeDistractors?: boolean }
): T {
  const raw = question.choices ?? [];
  if (raw.length <= MAX_MULTIPLE_CHOICES) {
    const relabeled: QuestionChoice[] = raw.map((c, idx) => ({
      ...c,
      id: CHOICE_IDS[idx] ?? 'A',
    }));
    const origCorrectIdx = Math.max(
      0,
      raw.findIndex((c) => c.id === question.correctChoiceId)
    );
    return {
      ...question,
      choices: relabeled,
      correctChoiceId: CHOICE_IDS[origCorrectIdx] ?? 'A',
    };
  }

  const correctIdx = Math.max(
    0,
    raw.findIndex((c) => c.id === question.correctChoiceId)
  );
  const correctChoice = raw[correctIdx];
  const distractors = raw.filter((_, idx) => idx !== correctIdx);

  let selectedDistractors: QuestionChoice[];
  if (options?.randomizeDistractors && distractors.length > MAX_MULTIPLE_CHOICES - 1) {
    const pool = [...distractors];
    selectedDistractors = [];
    while (selectedDistractors.length < MAX_MULTIPLE_CHOICES - 1 && pool.length > 0) {
      const pickIdx = randomInt(pool.length);
      selectedDistractors.push(pool.splice(pickIdx, 1)[0]);
    }
  } else {
    selectedDistractors = distractors.slice(0, MAX_MULTIPLE_CHOICES - 1);
  }

  // Keep relative document order when trimming deterministically
  const keepSet = new Set<QuestionChoice>([correctChoice, ...selectedDistractors]);
  const kept = raw.filter((c) => keepSet.has(c)).slice(0, MAX_MULTIPLE_CHOICES);
  const newCorrectIdx = Math.max(0, kept.indexOf(correctChoice));

  const relabeled: QuestionChoice[] = kept.map((c, idx) => ({
    ...c,
    id: CHOICE_IDS[idx] ?? 'A',
  }));

  return {
    ...question,
    choices: relabeled,
    correctChoiceId: CHOICE_IDS[newCorrectIdx] ?? 'A',
  };
}

/**
 * Shuffles a single question's answer choices (capped to max 3: A–C) into a
 * genuinely random order guaranteed to differ from `avoidOrders`.
 */
export function shuffleQuestionChoices(
  question: Question,
  options?: {
    avoidOrders?: string[][];
    avoidCorrectIds?: ChoiceId[];
    recentCorrectStreakId?: ChoiceId;
  }
): Question {
  const capped = limitQuestionToMaxChoices(question, { randomizeDistractors: true });
  const choices = capped.choices.slice(0, MAX_MULTIPLE_CHOICES);
  if (choices.length < 2) return capped;

  // If a choice explicitly references letters like "Both A and B", keep order safe.
  if (hasLetterCrossReference(choices)) {
    return capped;
  }

  const correctOrigIdx = Math.max(
    0,
    choices.findIndex((c) => c.id === capped.correctChoiceId)
  );
  const correctChoiceRef = choices[correctOrigIdx];

  // Keep "All of the above" / "None of the above" anchored at the bottom if present
  const anchorLast =
    choices.length >= 3 && isAnchorLastChoice(choices[choices.length - 1].text);
  const movable = anchorLast ? choices.slice(0, choices.length - 1) : choices;
  const tail = anchorLast ? [choices[choices.length - 1]] : [];

  const avoidSigs = new Set<string>(
    (options?.avoidOrders ?? [])
      .filter((arr) => arr.length === choices.length)
      .map(signatureOf)
  );
  // Always avoid the exact incoming order of this question as well
  const currentSig = signatureOf(choices.map((c) => c.text));
  const primaryAvoidSig = options?.avoidOrders?.[0]
    ? signatureOf(options.avoidOrders[0])
    : currentSig;

  const allPerms = permuteIndices(movable.length);
  const candidates = allPerms.map((perm) => {
    const ordered = [...perm.map((idx) => movable[idx]), ...tail];
    const sig = signatureOf(ordered.map((c) => c.text));
    const newCorrectIdx = ordered.indexOf(correctChoiceRef);
    const newCorrectId = CHOICE_IDS[Math.max(0, newCorrectIdx)] ?? 'A';
    return { ordered, sig, newCorrectId };
  });

  const avoidCorrectSet = new Set<ChoiceId>(options?.avoidCorrectIds ?? []);
  const streakId = options?.recentCorrectStreakId;

  // Tier 1: differs from ALL avoided orders + differs from avoided correct letters + avoids 3-in-a-row letter streak
  let pool = candidates.filter(
    (c) =>
      !avoidSigs.has(c.sig) &&
      c.sig !== currentSig &&
      !avoidCorrectSet.has(c.newCorrectId) &&
      (!streakId || c.newCorrectId !== streakId)
  );

  // Tier 2: differs from ALL avoided orders + differs from avoided correct letters
  if (pool.length === 0) {
    pool = candidates.filter(
      (c) =>
        !avoidSigs.has(c.sig) &&
        c.sig !== currentSig &&
        !avoidCorrectSet.has(c.newCorrectId)
    );
  }

  // Tier 3: differs from ALL avoided orders + current order
  if (pool.length === 0) {
    pool = candidates.filter((c) => !avoidSigs.has(c.sig) && c.sig !== currentSig);
  }

  // Tier 4: differs from the most recent order (covers 2-choice questions cleanly!)
  if (pool.length === 0) {
    pool = candidates.filter((c) => c.sig !== primaryAvoidSig);
  }

  // Tier 5: differs from current order
  if (pool.length === 0) {
    pool = candidates.filter((c) => c.sig !== currentSig);
  }

  const chosen = pool.length > 0 ? pool[randomInt(pool.length)] : candidates[0];

  const relabeled: QuestionChoice[] = chosen.ordered.map((choice, idx) => ({
    ...choice,
    id: CHOICE_IDS[idx] ?? 'A',
  }));

  return {
    ...capped,
    choices: relabeled,
    correctChoiceId: chosen.newCorrectId,
  };
}

/**
 * Shuffles every question in a test for Practice Mode, guaranteeing:
 * - No question repeats the previous practice order or the original test order (for 3+ choices)
 * - 2-choice questions strictly flip from the previous order
 * - Correct answer letters are varied across runs and never fall into long same-letter streaks
 */
export function buildShuffledPracticeQuestions(
  sourceQuestions: Question[],
  options?: {
    originalQuestions?: Question[];
    lastChoiceOrders?: Record<string, string[]>;
    lastCorrectChoiceIds?: Record<string, ChoiceId>;
  }
): {
  questions: Question[];
  nextChoiceOrders: Record<string, string[]>;
  nextCorrectChoiceIds: Record<string, ChoiceId>;
} {
  const originalById = new Map<string, Question>(
    (options?.originalQuestions ?? sourceQuestions).map((q) => [q.id, q])
  );

  const nextChoiceOrders: Record<string, string[]> = { ...(options?.lastChoiceOrders ?? {}) };
  const nextCorrectChoiceIds: Record<string, ChoiceId> = {
    ...(options?.lastCorrectChoiceIds ?? {}),
  };

  const recentLetters: ChoiceId[] = [];
  const shuffled: Question[] = [];

  for (const q of sourceQuestions) {
    const avoidOrders: string[][] = [];
    const prevOrder = options?.lastChoiceOrders?.[q.id];
    if (prevOrder && prevOrder.length > 0) {
      avoidOrders.push(prevOrder);
    }
    const origQ = originalById.get(q.id);
    if (origQ) {
      avoidOrders.push(getChoiceOrderSignature(origQ.choices));
    }
    avoidOrders.push(getChoiceOrderSignature(q.choices));

    const avoidCorrectIds: ChoiceId[] = [];
    const prevCorrect = options?.lastCorrectChoiceIds?.[q.id];
    if (prevCorrect) avoidCorrectIds.push(prevCorrect);
    if (origQ) avoidCorrectIds.push(origQ.correctChoiceId);

    // Prevent more than 2 identical correct letters in a row across questions
    const recentStreakId =
      recentLetters.length >= 2 &&
      recentLetters[recentLetters.length - 1] === recentLetters[recentLetters.length - 2]
        ? recentLetters[recentLetters.length - 1]
        : undefined;

    const nextQ = shuffleQuestionChoices(q, {
      avoidOrders,
      avoidCorrectIds,
      recentCorrectStreakId: recentStreakId,
    });

    shuffled.push(nextQ);
    nextChoiceOrders[q.id] = getChoiceOrderSignature(nextQ.choices);
    nextCorrectChoiceIds[q.id] = nextQ.correctChoiceId;
    recentLetters.push(nextQ.correctChoiceId);
  }

  return {
    questions: shuffled,
    nextChoiceOrders,
    nextCorrectChoiceIds,
  };
}

export function hasNumericQuestions(questions: Question[]): boolean {
  return questions.some((q) => /\d/.test(q.prompt));
}

// ============================================================================
// Exact-Safe Local Math Fallback (used only if live AI endpoint is unavailable)
// ============================================================================

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function pickDifferentInt(
  original: number,
  min: number,
  max: number,
  avoid?: Set<number>
): number {
  const candidates: number[] = [];
  for (let v = min; v <= max; v++) {
    if (v === original) continue;
    if (avoid && avoid.has(v)) continue;
    candidates.push(v);
  }
  if (candidates.length === 0) {
    return original + 1;
  }
  return candidates[randomInt(candidates.length)];
}

function buildNumericDistractors(
  answer: number,
  extras: number[],
  count: number,
  allowNegative: boolean
): number[] {
  const pool = new Set<number>();
  for (const val of extras) {
    if (Number.isFinite(val) && val !== answer && (allowNegative || val >= 0)) {
      pool.add(Math.round(val * 100) / 100);
    }
  }
  const step = Math.abs(answer) >= 50 ? 5 : Math.abs(answer) >= 15 ? 2 : 1;
  const offsets = [step, -step, step * 2, -step * 2, step * 3, 1, -1, 2, -2, 3, -3, 10, -10];
  for (const d of offsets) {
    if (pool.size >= count + 3) break;
    const candidate = Math.round((answer + d) * 100) / 100;
    if (candidate !== answer && (allowNegative || candidate >= 0)) {
      pool.add(candidate);
    }
  }
  const arr = Array.from(pool);
  // Randomly select `count` unique distractors
  const picked: number[] = [];
  while (picked.length < count && arr.length > 0) {
    const idx = randomInt(arr.length);
    picked.push(arr.splice(idx, 1)[0]);
  }
  let fallback = answer + 1;
  while (picked.length < count) {
    if (fallback !== answer && !picked.includes(fallback)) picked.push(fallback);
    fallback++;
  }
  return picked;
}

function formatFractionLatex(num: number, den: number, useDfrac: boolean): string {
  const g = gcd(num, den);
  const sn = num / g;
  const sd = den / g;
  if (sd === 1) return `$${sn}$`;
  const cmd = useDfrac ? '\\dfrac' : '\\frac';
  return `$${cmd}{${sn}}{${sd}}$`;
}

function parseExactNumberFromChoice(text: string): number | null {
  const stripped = text.replace(/\$/g, '').replace(/,/g, '').trim();
  if (/^-?\d+(\.\d+)?$/.test(stripped)) {
    return Number(stripped);
  }
  return null;
}

function tryVaryQuestionNumbersLocally(
  question: Question,
  previousPrompt?: string
): { question: Question; changed: boolean } {
  const choiceCount = Math.min(MAX_MULTIPLE_CHOICES, Math.max(2, question.choices.length));
  const useLatexChoices = question.choices.some((c) => c.text.includes('$'));
  const correctChoice = question.choices.find((c) => c.id === question.correctChoiceId);
  const avoidNums = new Set<number>();
  if (previousPrompt) {
    const prevMatches = previousPrompt.match(/\d+/g) ?? [];
    for (const m of prevMatches) avoidNums.add(Number(m));
  }

  // Pattern 1: Simple linear equation "ax + b = c" or "ax - b = c" or "x + b = c"
  const eqMatch = question.prompt.match(
    /(\$?)\s*(\d*)\s*([a-zA-Z])\s*([+-])\s*(\d+)\s*=\s*(\d+)\s*(\$?)/
  );
  if (eqMatch && correctChoice) {
    const [, openDollar, rawA, variable, op, rawB, rawC, closeDollar] = eqMatch;
    const a = rawA ? Number(rawA) : 1;
    const b = Number(rawB);
    const c = Number(rawC);
    const origX = op === '+' ? (c - b) / a : (c + b) / a;
    const parsedCorrect = parseExactNumberFromChoice(
      correctChoice.text.replace(new RegExp(`^\\$?\\s*${variable}\\s*=\\s*`, 'i'), '')
    );
    if (
      Number.isInteger(origX) &&
      parsedCorrect !== null &&
      Math.abs(parsedCorrect - origX) < 1e-6
    ) {
      const newA = a === 1 ? 1 : pickDifferentInt(a, 2, Math.max(9, a + 4), avoidNums);
      const newX = pickDifferentInt(origX, 2, Math.max(12, origX + 5), avoidNums);
      const newB = pickDifferentInt(b, 2, Math.max(15, b + 6), avoidNums);
      const newC = op === '+' ? newA * newX + newB : newA * newX - newB;
      if (newC > 0) {
        const eqStr = `${openDollar}${newA === 1 ? '' : newA}${variable} ${op} ${newB} = ${newC}${closeDollar}`;
        const newPrompt = question.prompt.replace(eqMatch[0], eqStr);
        const hasVarPrefix = new RegExp(`${variable}\\s*=`, 'i').test(correctChoice.text);
        const formatAns = (val: number) => {
          const core = hasVarPrefix ? `${variable} = ${val}` : `${val}`;
          return useLatexChoices ? `$${core}$` : core;
        };
        const distractors = buildNumericDistractors(
          newX,
          [newX + 1, newX - 1, newX + 2, op === '+' ? newC + newB : newC - newB],
          choiceCount - 1,
          false
        );
        const newChoices: QuestionChoice[] = [
          { id: 'A', text: formatAns(newX) },
          ...distractors.map((d, idx) => ({
            id: CHOICE_IDS[idx + 1] ?? 'B',
            text: formatAns(d),
          })),
        ];
        return {
          changed: true,
          question: {
            ...question,
            prompt: newPrompt,
            choices: newChoices,
            correctChoiceId: 'A',
            explanation:
              op === '+'
                ? `Subtract ${newB} from ${newC} to get ${newC - newB}${newA > 1 ? `, then divide by ${newA}` : ''}: ${variable} = ${newX}.`
                : `Add ${newB} to ${newC} to get ${newC + newB}${newA > 1 ? `, then divide by ${newA}` : ''}: ${variable} = ${newX}.`,
          },
        };
      }
    }
  }

  // Pattern 2: Percentage "p% of N"
  const pctMatch = question.prompt.match(/(\d+)\s*%\s+of\s+(\$?)(\d+)/i);
  if (pctMatch && correctChoice) {
    const [, rawP, currency, rawN] = pctMatch;
    const origP = Number(rawP);
    const origN = Number(rawN);
    const origAns = (origP / 100) * origN;
    const parsedCorrect = parseExactNumberFromChoice(correctChoice.text.replace(/^\$/, ''));
    if (parsedCorrect !== null && Math.abs(parsedCorrect - origAns) < 1e-4) {
      const cleanPercents = [10, 15, 20, 25, 30, 40, 50, 60, 75, 80].filter(
        (p) => p !== origP && !avoidNums.has(p)
      );
      const newP = cleanPercents[randomInt(cleanPercents.length)] ?? 25;
      const baseOptions = [40, 60, 80, 120, 160, 200, 240, 300, 320, 400].filter(
        (n) => n !== origN && !avoidNums.has(n) && ((newP * n) % 100 === 0)
      );
      const newN = baseOptions[randomInt(baseOptions.length)] ?? 200;
      const newAns = (newP * newN) / 100;
      const newPrompt = question.prompt.replace(pctMatch[0], `${newP}% of ${currency}${newN}`);
      const fmt = (val: number) => `${currency}${val}`;
      const distractors = buildNumericDistractors(
        newAns,
        [newAns + 10, newAns - 10, Math.round(newAns * 1.5), Math.round(newN - newAns)],
        choiceCount - 1,
        false
      );
      const newChoices: QuestionChoice[] = [
        { id: 'A', text: fmt(newAns) },
        ...distractors.map((d, idx) => ({
          id: CHOICE_IDS[idx + 1] ?? 'B',
          text: fmt(d),
        })),
      ];
      return {
        changed: true,
        question: {
          ...question,
          prompt: newPrompt,
          choices: newChoices,
          correctChoiceId: 'A',
          explanation: `${newP}% of ${currency}${newN} is ${newP / 100} × ${newN} = ${fmt(newAns)}.`,
        },
      };
    }
  }

  // Pattern 3: Fraction addition/subtraction "\frac{a}{b} + \frac{c}{d}"
  const fracMatch = question.prompt.match(
    /(\$?)\s*\\(d?frac)\{(\d+)\}\{(\d+)\}\s*([+-])\s*\\(d?frac)\{(\d+)\}\{(\d+)\}\s*(\$?)/
  );
  if (fracMatch) {
    const [, openDollar, cmd, rawA, rawB, op, , rawC, rawD, closeDollar] = fracMatch;
    const origA = Number(rawA);
    const origB = Number(rawB);
    const origC = Number(rawC);
    const origD = Number(rawD);
    const useDfrac = cmd === 'dfrac';
    const denoms = [4, 5, 6, 8, 10, 12];
    const newB = denoms.filter((d) => d !== origB)[randomInt(denoms.length - 1)] ?? 6;
    const sameDenom = origB === origD;
    const newD = sameDenom ? newB : denoms.find((d) => d !== newB && d % newB === 0) ?? newB;
    let newA = pickDifferentInt(origA, 1, newB - 1);
    let newC = pickDifferentInt(origC, 1, newD - 1);
    if (op === '-' && newA / newB <= newC / newD) {
      newA = Math.max(2, newB - 1);
      newC = 1;
    }
    const commonDen = (newB * newD) / gcd(newB, newD);
    const num1 = newA * (commonDen / newB);
    const num2 = newC * (commonDen / newD);
    const ansNum = op === '+' ? num1 + num2 : num1 - num2;
    if (ansNum > 0) {
      const expr = `${openDollar}\\${cmd}{${newA}}{${newB}} ${op} \\${cmd}{${newC}}{${newD}}${closeDollar}`;
      const newPrompt = question.prompt.replace(fracMatch[0], expr);
      const ansText = formatFractionLatex(ansNum, commonDen, useDfrac);
      const wrongTexts = new Set<string>();
      const rawWrongPairs: Array<[number, number]> = [
        [newA + newC, newB + newD],
        [Math.max(1, ansNum + 1), commonDen],
        [Math.max(1, ansNum - 1), commonDen],
        [ansNum + 2, commonDen],
        [Math.max(1, Math.abs(num1 - num2)), commonDen],
      ];
      for (const [wn, wd] of rawWrongPairs) {
        if (wn <= 0 || wd <= 0) continue;
        const t = formatFractionLatex(wn, wd, useDfrac);
        if (t !== ansText) wrongTexts.add(t);
        if (wrongTexts.size >= choiceCount - 1) break;
      }
      let extraNum = ansNum + 1;
      while (wrongTexts.size < choiceCount - 1) {
        const t = formatFractionLatex(extraNum, commonDen + 1, useDfrac);
        if (t !== ansText) wrongTexts.add(t);
        extraNum++;
      }
      const newChoices: QuestionChoice[] = [
        { id: 'A', text: ansText },
        ...Array.from(wrongTexts)
          .slice(0, choiceCount - 1)
          .map((t, idx) => ({ id: CHOICE_IDS[idx + 1] ?? 'B', text: t })),
      ];
      return {
        changed: true,
        question: {
          ...question,
          prompt: newPrompt,
          choices: newChoices,
          correctChoiceId: 'A',
          explanation: `Convert to a common denominator (${commonDen}) and ${op === '+' ? 'add' : 'subtract'} the numerators to get ${ansText}.`,
        },
      };
    }
  }

  // Pattern 4: Direct two-number arithmetic "a + b", "a - b", "a × b", "a ÷ b"
  const arithMatch = question.prompt.match(
    /(\$?)\s*(\d+)\s*(\\times|\\div|\\cdot|[+\-×÷*/])\s*(\d+)\s*(\$?)/
  );
  if (arithMatch && correctChoice) {
    const [, openDollar, rawA, rawOp, rawB, closeDollar] = arithMatch;
    const a = Number(rawA);
    const b = Number(rawB);
    const opNorm =
      rawOp === '\\times' || rawOp === '\\cdot' || rawOp === '×' || rawOp === '*'
        ? '*'
        : rawOp === '\\div' || rawOp === '÷' || rawOp === '/'
          ? '/'
          : rawOp;

    const origAns =
      opNorm === '+' ? a + b : opNorm === '-' ? a - b : opNorm === '*' ? a * b : b !== 0 ? a / b : NaN;
    const parsedCorrect = parseExactNumberFromChoice(correctChoice.text);

    if (Number.isFinite(origAns) && parsedCorrect !== null && Math.abs(parsedCorrect - origAns) < 1e-6) {
      let newA = a;
      let newB = b;
      let newAns = origAns;

      if (opNorm === '+') {
        const minA = Math.max(2, Math.floor(a * 0.6));
        const maxA = Math.max(a + 6, Math.ceil(a * 1.4));
        const minB = Math.max(2, Math.floor(b * 0.6));
        const maxB = Math.max(b + 6, Math.ceil(b * 1.4));
        newA = pickDifferentInt(a, minA, maxA, avoidNums);
        newB = pickDifferentInt(b, minB, maxB, avoidNums);
        newAns = newA + newB;
      } else if (opNorm === '-') {
        const minA = Math.max(6, Math.floor(a * 0.7));
        const maxA = Math.max(a + 8, Math.ceil(a * 1.4));
        newA = pickDifferentInt(a, minA, maxA, avoidNums);
        const maxB = origAns >= 0 ? Math.max(2, newA - 1) : Math.max(b + 6, Math.ceil(b * 1.4));
        newB = pickDifferentInt(b, Math.max(2, Math.floor(b * 0.6)), maxB, avoidNums);
        newAns = newA - newB;
      } else if (opNorm === '*') {
        newA = pickDifferentInt(a, Math.max(2, a - 4), Math.max(12, a + 4), avoidNums);
        newB = pickDifferentInt(b, Math.max(2, b - 4), Math.max(12, b + 4), avoidNums);
        newAns = newA * newB;
      } else if (opNorm === '/' && Number.isInteger(origAns) && origAns > 0) {
        newB = pickDifferentInt(b, Math.max(2, b - 3), Math.max(12, b + 4), avoidNums);
        newAns = pickDifferentInt(origAns, Math.max(2, origAns - 4), Math.max(12, origAns + 5), avoidNums);
        newA = newB * newAns;
      } else {
        return { question, changed: false };
      }

      const expr = `${openDollar}${newA} ${rawOp} ${newB}${closeDollar}`;
      const newPrompt = question.prompt.replace(arithMatch[0], expr);
      const fmt = (val: number) => (useLatexChoices ? `$${val}$` : `${val}`);
      const distractors = buildNumericDistractors(
        newAns,
        [
          opNorm === '*' ? newA + newB : newA * newB,
          opNorm === '+' ? Math.abs(newA - newB) : newA + newB,
          newAns + newB,
          newAns - 1,
          newAns + 1,
        ],
        choiceCount - 1,
        origAns < 0
      );
      const newChoices: QuestionChoice[] = [
        { id: 'A', text: fmt(newAns) },
        ...distractors.map((d, idx) => ({
          id: CHOICE_IDS[idx + 1] ?? 'B',
          text: fmt(d),
        })),
      ];
      return {
        changed: true,
        question: {
          ...question,
          prompt: newPrompt,
          choices: newChoices,
          correctChoiceId: 'A',
          explanation: `${newA} ${opNorm === '*' ? '×' : opNorm === '/' ? '÷' : opNorm} ${newB} = ${newAns}.`,
        },
      };
    }
  }

  return { question, changed: false };
}

export interface VaryPracticeResult {
  questions: Question[];
  changedCount: number;
  source: 'ai' | 'local';
  nextChoiceOrders: Record<string, string[]>;
  nextCorrectChoiceIds: Record<string, ChoiceId>;
  notice?: string;
}

/**
 * Generates fresh practice questions with new numbers and strictly varied,
 * never-repeating randomized answer choices.
 * Uses the live Gemini `/api/vary-test` endpoint first and falls back cleanly
 * to the exact local math variator if the backend is offline or unconfigured.
 */
export async function varyPracticeQuestions(params: {
  test: TestDocument;
  currentPracticeQuestions?: Question[];
  settings: AppSettings;
  lastChoiceOrders?: Record<string, string[]>;
  lastCorrectChoiceIds?: Record<string, ChoiceId>;
}): Promise<VaryPracticeResult> {
  const { test, currentPracticeQuestions, settings, lastChoiceOrders, lastCorrectChoiceIds } =
    params;

  const previousPrompts = (currentPracticeQuestions ?? []).map((q) => ({
    id: q.id,
    prompt: q.prompt,
  }));

  try {
    const res = await fetch(apiUrl('/api/vary-test'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: test.title,
        subject: test.subject,
        questions: test.questions,
        previousPrompts,
        model: settings.geminiModel,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as VaryTestResponse;
      if (Array.isArray(data.questions) && data.questions.length === test.questions.length) {
        const shuffled = buildShuffledPracticeQuestions(data.questions, {
          originalQuestions: test.questions,
          lastChoiceOrders,
          lastCorrectChoiceIds,
        });
        return {
          questions: shuffled.questions,
          changedCount: data.changedCount,
          source: 'ai',
          nextChoiceOrders: shuffled.nextChoiceOrders,
          nextCorrectChoiceIds: shuffled.nextCorrectChoiceIds,
        };
      }
    }
  } catch {
    // Fall back to local exact math variation below
  }

  // Offline / local fallback
  const prevById = new Map((currentPracticeQuestions ?? []).map((q) => [q.id, q.prompt]));
  let changedCount = 0;
  const varied = test.questions.map((q) => {
    const result = tryVaryQuestionNumbersLocally(q, prevById.get(q.id));
    if (result.changed) changedCount++;
    return result.question;
  });

  const shuffled = buildShuffledPracticeQuestions(varied, {
    originalQuestions: test.questions,
    lastChoiceOrders,
    lastCorrectChoiceIds,
  });

  const notice =
    changedCount > 0
      ? `Updated numbers on ${changedCount} ${changedCount === 1 ? 'question' : 'questions'} and mixed up all answer choices.`
      : 'Answer choices have been mixed up into a fresh order. (Word-problem number changes need an active connection.)';

  return {
    questions: shuffled.questions,
    changedCount,
    source: 'local',
    nextChoiceOrders: shuffled.nextChoiceOrders,
    nextCorrectChoiceIds: shuffled.nextCorrectChoiceIds,
    notice,
  };
}
