import type { AppTabId, LessonQuestionCategory, LessonType } from '../../shared/types';

export interface FeatureTabDefinition {
  id: AppTabId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface HomeActionDefinition {
  id: 'new-test' | 'clean-worksheet' | 'new-lesson';
  tabId: Exclude<AppTabId, 'home'>;
  title: string;
  subtitle: string;
  badge: string;
  acceptsDrop?: boolean;
}

/**
 * Central registry for top navigation tabs.
 * Adding a new feature tab here automatically wires it into the top menu bar.
 */
export const FEATURE_TABS: FeatureTabDefinition[] = [
  {
    id: 'home',
    label: 'Home',
    shortLabel: 'Home',
    description: 'Quick actions and recent activity across Magenta.',
  },
  {
    id: 'tests',
    label: 'Tests',
    shortLabel: 'Tests',
    description: 'Accessible multiple-choice tests from PDFs.',
  },
  {
    id: 'worksheets',
    label: 'Worksheets',
    shortLabel: 'Worksheets',
    description: 'Clean blurry scans and rebuild large-print sheets.',
  },
  {
    id: 'lessons',
    label: 'Lessons',
    shortLabel: 'Lessons',
    description: 'Step-by-step Spellers Method lessons with instant checks.',
  },
];

/**
 * Central registry for primary action cards shown on the Home page.
 * New features can add an entry here so they appear alongside existing tools.
 */
export const HOME_ACTIONS: HomeActionDefinition[] = [
  {
    id: 'new-lesson',
    tabId: 'lessons',
    title: 'New Lesson',
    subtitle: 'Combine PDFs or photos into a guided lesson',
    badge: 'Lessons',
  },
  {
    id: 'new-test',
    tabId: 'tests',
    title: 'New Test',
    subtitle: 'Turn a PDF into an accessible test',
    badge: 'Tests',
    acceptsDrop: true,
  },
  {
    id: 'clean-worksheet',
    tabId: 'worksheets',
    title: 'Clean Worksheet',
    subtitle: 'Sharpen blurry scans into crisp large print',
    badge: 'Worksheets',
    acceptsDrop: true,
  },
];

export const LESSON_SUBJECT_PRESETS: string[] = [
  'Science',
  'History',
  'English',
  'Mathematics',
  'Social Studies',
  'Geography',
  'Art & Music',
  'Life Skills',
  'General',
];

export interface LessonTypeMeta {
  id: LessonType;
  label: string;
  shortLabel: string;
  description: string;
}

export const LESSON_TYPE_OPTIONS: LessonTypeMeta[] = [
  {
    id: 'wonder',
    label: 'Wonder & Discovery',
    shortLabel: 'Wonder',
    description: 'Wonderopolis-style curiosity hook, Wonder Words, and Spellboard checks',
  },
  {
    id: 'guided',
    label: 'Guided Lesson',
    shortLabel: 'Guided',
    description: 'Balanced reading chunks, key words, and scaffolded checks',
  },
  {
    id: 'reading',
    label: 'Reading & Story',
    shortLabel: 'Reading',
    description: 'Narrative passages with plot, character, and meaning checks',
  },
  {
    id: 'vocabulary',
    label: 'Vocabulary & Facts',
    shortLabel: 'Vocabulary',
    description: 'Key terms, Wonder Words, and targeted spelling practice',
  },
  {
    id: 'concept',
    label: 'Concept Deep Dive',
    shortLabel: 'Concepts',
    description: 'Step-by-step explanations of how ideas connect and work',
  },
  {
    id: 'review',
    label: 'Study Review',
    shortLabel: 'Review',
    description: 'Synthesizes notes and handouts for quick mastery checks',
  },
];

export function getLessonTypeLabel(type: LessonType): string {
  return LESSON_TYPE_OPTIONS.find((opt) => opt.id === type)?.label ?? 'Wonder & Discovery';
}

export function getLessonQuestionCategoryMeta(category: LessonQuestionCategory): {
  label: string;
  color: string;
  bg: string;
  border: string;
} {
  switch (category) {
    case 'spell':
      return {
        label: 'Spell Word',
        color: 'var(--accent-ink)',
        bg: 'var(--accent-soft)',
        border: 'var(--accent-soft-border)',
      };
    case 'known':
      return {
        label: 'Known',
        color: 'var(--correct)',
        bg: 'var(--correct-bg)',
        border: 'var(--correct-border)',
      };
    case 'semi_open':
      return {
        label: 'Semi-Open',
        color: '#2563eb',
        bg: 'rgba(37, 99, 235, 0.11)',
        border: 'rgba(37, 99, 235, 0.35)',
      };
    case 'prior_knowledge':
      return {
        label: 'Prior Knowledge',
        color: '#b45309',
        bg: 'rgba(217, 119, 6, 0.12)',
        border: 'rgba(217, 119, 6, 0.36)',
      };
    case 'open':
      return {
        label: 'Keep Wondering',
        color: '#7c3aed',
        bg: 'rgba(124, 58, 237, 0.12)',
        border: 'rgba(124, 58, 237, 0.36)',
      };
    default:
      return {
        label: 'Check',
        color: 'var(--accent-ink)',
        bg: 'var(--accent-soft)',
        border: 'var(--accent-soft-border)',
      };
  }
}
