import type { LessonDocument } from '../../shared/types';

export function createSampleWonderLesson(): LessonDocument {
  const now = Date.now();
  return {
    id: `lesson-sample-${now}`,
    title: 'Why Do Leaves Change Color?',
    wonderQuestion: 'Ever wonder how green summer leaves transform into brilliant shades of red, orange, and gold?',
    subject: 'Science',
    lessonType: 'wonder',
    summary:
      'Discover how sunlight, chlorophyll, and hidden autumn pigments turn green forests into a rainbow of fall colors.',
    createdAt: now,
    lastOpenedAt: now,
    sections: [
      {
        id: 'sec-1',
        heading: 'The Green Food Factory',
        passage:
          'All spring and summer long, tree leaves work like tiny solar-powered food factories. Inside each leaf is a bright green pigment called chlorophyll that absorbs sunlight. Using energy from sunlight, water from the roots, and carbon dioxide from the air, trees carry out photosynthesis to make glucose for energy.',
        didYouKnow:
          'A single mature oak tree can grow more than 200,000 leaves in a single summer!',
        keyWords: ['chlorophyll', 'sunlight', 'photosynthesis', 'glucose'],
        questions: [
          {
            id: 'ls-1-q-1',
            label: 'Part 1 · Question 1',
            category: 'spell',
            prompt: 'Spell the Wonder Word: SUNLIGHT',
            spellAnswer: 'SUNLIGHT',
            acceptedAnswers: ['SUNLIGHT'],
            choices: [
              { id: 'A', text: 'Sunlight' },
              { id: 'B', text: 'Chlorophyll' },
              { id: 'C', text: 'Glucose' },
              { id: 'D', text: 'Pigment' },
            ],
            correctChoiceId: 'A',
            explanation: 'Sunlight provides the energy leaves need to power photosynthesis.',
          },
          {
            id: 'ls-1-q-2',
            label: 'Part 1 · Question 2',
            category: 'known',
            prompt: 'What bright green pigment inside a leaf absorbs sunlight?',
            spellAnswer: 'CHLOROPHYLL',
            acceptedAnswers: ['CHLOROPHYLL'],
            choices: [
              { id: 'A', text: 'Glucose' },
              { id: 'B', text: 'Chlorophyll' },
              { id: 'C', text: 'Carotene' },
              { id: 'D', text: 'Carbon dioxide' },
            ],
            correctChoiceId: 'B',
            explanation: 'Chlorophyll is the green pigment that captures sunlight energy inside leaves.',
          },
          {
            id: 'ls-1-q-3',
            label: 'Part 1 · Question 3',
            category: 'prior_knowledge',
            prompt: 'If a branch has 12 leaves and 4 more sprout, how many leaves are on the branch?',
            spellAnswer: '16',
            acceptedAnswers: ['16', 'SIXTEEN'],
            choices: [
              { id: 'A', text: '14' },
              { id: 'B', text: '15' },
              { id: 'C', text: '16' },
              { id: 'D', text: '18' },
            ],
            correctChoiceId: 'C',
            explanation: 'Adding $12 + 4$ gives $16$ leaves in total.',
          },
        ],
      },
      {
        id: 'sec-2',
        heading: 'Hidden Colors Revealed',
        passage:
          'When autumn arrives, the days grow shorter and cooler nights signal trees to prepare for winter rest. Leaves stop making new chlorophyll, and the green color gradually fades away. That reveals warm yellow and orange pigments called carotenoids that were hiding inside the leaf all along.',
        didYouKnow:
          'Carotenoids are the very same pigments that give carrots and sweet corn their bright colors!',
        keyWords: ['autumn', 'pigments', 'carotenoids'],
        questions: [
          {
            id: 'ls-2-q-1',
            label: 'Part 2 · Question 1',
            category: 'known',
            prompt: 'Which season signals trees to stop making chlorophyll and prepare for winter?',
            spellAnswer: 'AUTUMN',
            acceptedAnswers: ['AUTUMN', 'FALL'],
            choices: [
              { id: 'A', text: 'Spring' },
              { id: 'B', text: 'Summer' },
              { id: 'C', text: 'Autumn' },
              { id: 'D', text: 'Winter' },
            ],
            correctChoiceId: 'C',
            explanation: 'Shorter days and cooler nights in autumn signal trees to slow down food production.',
          },
          {
            id: 'ls-2-q-2',
            label: 'Part 2 · Question 2',
            category: 'open',
            prompt: 'Keep Wondering: Which autumn leaf color is your favorite to spot outside?',
            spellAnswer: 'GOLD',
            acceptedAnswers: ['RED', 'ORANGE', 'YELLOW', 'GOLD', 'CRIMSON'],
            isOpenEnded: true,
            choices: [
              { id: 'A', text: 'Fiery red' },
              { id: 'B', text: 'Bright orange' },
              { id: 'C', text: 'Golden yellow' },
              { id: 'D', text: 'A mix of every color' },
            ],
            correctChoiceId: 'D',
            explanation: 'Every autumn color tells a story about the chemistry happening inside each leaf.',
          },
        ],
      },
    ],
  };
}
