import { describe, expect, it } from 'vitest';
import { courseById, courses } from '../data/courses';
import type { Exercise } from '../types';
import { grade } from './grade';
import type { Memory } from './memory';
import { buildReview, dueItems, itemsOfCourse } from './session';
import {
  buildVerbReview,
  buildVerbSentence,
  buildVerbSession,
  familyProgress,
  frenchInfinitives,
  translateVerb,
  verbCue,
  verbDecoys,
  verbExercise,
  verbFamilies,
  verbItems,
} from './verbs';
import { normalize, tokenize } from './grade';
import { verbSentences } from '../data/verbSentences';

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const now = new Date(2026, 2, 10, 12).getTime();
const DAY = 24 * 60 * 60 * 1000;

const memoryOf = (course: (typeof courses)[number], halfLifeDays: number, lastSeen = now - DAY / 10): Memory =>
  Object.fromEntries(verbItems(course).map((item) => [item.id, { halfLifeDays, lastSeen }]));

function expectSolvable(step: Exercise) {
  if (step.kind === 'choice') {
    expect(step.options).toContain(step.answer);
    expect(new Set(step.options).size, step.shown).toBe(step.options.length);
    expect(step.options.length, step.shown).toBeGreaterThanOrEqual(3);
  }
  if (step.kind === 'type') expect(grade(step.answers, step.answers[0], { exactAccents: true })).toBe('correct');
}

describe.each(courses.map((course) => [course.label, course] as const))('%s verbs', (_, course) => {
  it('teaches at least a hundred verbs, each exactly once', () => {
    const names = verbItems(course).map((item) => item.verb!.name);
    expect(names.length).toBeGreaterThanOrEqual(100);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it('gives every verb the same number of forms', () => {
    const counts = new Set(verbItems(course).map((item) => item.verb!.forms.length));
    expect(counts.size).toBe(1);
  });

  it('builds a solvable session for every family, starting with its table', () => {
    for (const family of verbFamilies(course)) {
      const steps = buildVerbSession(course, family.id, {}, now);
      expect(steps[0].kind).toBe('verbs');
      steps.forEach(expectSolvable);
    }
  });

  it('raises difficulty with memory', () => {
    const item = verbItems(course)[0];
    const weak = new Set(Array.from({ length: 30 }, () => verbExercise(course, item, {}).kind));
    expect([...weak].sort()).toEqual(['choice', 'type']);
    const middle = new Set(Array.from({ length: 30 }, () => verbExercise(course, item, memoryOf(course, 3)).kind));
    expect([...middle].sort()).toEqual(['arrange', 'type']);
    const strong = verbExercise(course, item, memoryOf(course, 30));
    if (strong.kind !== 'type') throw new Error('expected a typed exercise');
    expect(strong.answers[0]).toBe([item.verb!.name, ...item.verb!.forms].join(' '));
  });

  it('shows only the French meaning, never the verb, and tells apart verbs that share it', () => {
    const steps = verbItems(course).flatMap((item) => [0, 3, 30].map((halfLifeDays) => verbExercise(course, item, memoryOf(course, halfLifeDays))));
    for (const step of steps) {
      // The sentence exercises show the verb on purpose: what they ask is its meaning, or the order of the words.
      if ((step.kind !== 'choice' && step.kind !== 'type') || (step.kind === 'type' && step.shownIsTarget)) continue;
      const verb = verbItems(course).find((item) => item.id === step.itemIds[0])!.verb!;
      expect(step.shown?.split(/[ (),…]+/), step.shown).not.toContain(verb.name);
    }
    const cues = verbItems(course).map((item) => verbCue(course, item.verb!));
    expect(new Set(cues).size).toBe(cues.length);
  });

  it('starts a mixed review with unseen verbs', () => {
    const steps = buildVerbReview(course, {}, now);
    expect(steps).toHaveLength(12);
    steps.forEach(expectSolvable);
  });

  it('feeds studied verbs into the main reviews, and ignores unseen ones', () => {
    const verb = verbItems(course)[0];
    const memory = { [verb.id]: { halfLifeDays: 1, lastSeen: now - 3 * DAY } };
    expect(itemsOfCourse(course).some((item) => item.id === verb.id)).toBe(true);
    expect(dueItems(course, memory, now).map((item) => item.id)).toEqual([verb.id]);
    expect(buildReview(course, memory, now)).toHaveLength(1);
    expect(dueItems(course, {}, now)).toEqual([]);
  });

  it('counts remembered verbs per family', () => {
    const family = verbFamilies(course)[0];
    expect(familyProgress(course, family, {}, now)).toBe(0);
    expect(familyProgress(course, family, memoryOf(course, 30), now)).toBe(family.verbs.length);
  });
});

describe('verb forms', () => {
  const find = (id: string, name: string) => verbItems(courseById(id)).find((item) => item.verb!.name === name)!;

  it('keeps the principal parts in order', () => {
    expect(find('en', 'go').target).toBe('go, went, gone');
    expect(find('de', 'fahren').target).toBe('fahren, fährt, fuhr, ist gefahren');
  });
});

describe.each(courses.map((course) => [course.label, course] as const))('%s verb sentences in exercises', (_, course) => {
  it('asks the French infinitive of the verb in colour, and accepts each of its meanings', () => {
    for (const item of verbItems(course)) {
      const step = translateVerb(course, item, () => 0.99);
      if (step?.kind !== 'type') throw new Error(`no translation for ${item.verb!.name}`);
      expect(step.marked!.length).toBeGreaterThan(0);
      for (const meaning of frenchInfinitives(item.verb!)) expect(grade(step.answers, meaning)).toBe('correct');
      expect(step.answers).not.toContain('');
    }
  });

  it('builds a sentence from words that hold the answer, plus wrong verbs', () => {
    for (const item of verbItems(course)) {
      for (const seed of [0, 0.5, 0.99]) {
        const step = buildVerbSentence(course, item, () => seed);
        if (step?.kind !== 'arrange') throw new Error(`no sentence for ${item.verb!.name}`);
        const bank = step.bank.map((word) => normalize(word));
        const needed = normalize(step.answers[0]).split(' ');
        for (const word of new Set(needed)) {
          expect(bank.filter((each) => each.split(' ').includes(word)).length, `${step.answers[0]}: ${word}`).toBeGreaterThan(0);
        }
        expect(grade(step.answers, step.answers[0])).toBe('correct');
      }
    }
  });

  it('slips in other verbs of the same form, never another tense of the verb itself', () => {
    for (const item of verbItems(course)) {
      const verb = item.verb!;
      for (const sentence of verbSentences(course, verb.name)) {
        const decoys = verbDecoys(course, verb, sentence, seeded(sentence.text.length));
        expect(decoys.length, sentence.text).toBeGreaterThanOrEqual(3);
        const words = new Set(tokenize(sentence.text).map((word) => word.toLowerCase()));
        for (const decoy of decoys) expect(words.has(decoy.toLowerCase()), `${sentence.text}: ${decoy}`).toBe(false);
        // « drove » with « I have never driven a lorry » would make a correct sentence of its own.
        const otherTenses = verb.forms.flatMap((form) => form.split(' ')).filter((word) => word !== verb.name);
        if (sentence.slot !== 'inf') for (const word of otherTenses) expect(decoys, sentence.text).not.toContain(word);
        const twins = verbItems(course).filter((other) => other.verb!.name !== verb.name && frenchInfinitives(other.verb!).some((meaning) => frenchInfinitives(verb).includes(meaning)));
        for (const twin of twins) expect(decoys).not.toContain(twin.verb!.name);
      }
    }
  });
});

describe('French infinitives', () => {
  it('reads every meaning of a gloss, without notes, and with or without the reflexive pronoun', () => {
    const verb = (fr: string) => ({ name: 'x', fr, forms: [] });
    expect(frenchInfinitives(verb('jeter, lancer'))).toEqual(['jeter', 'lancer']);
    expect(frenchInfinitives(verb('élever (animaux)'))).toEqual(['élever']);
    expect(frenchInfinitives(verb("s'agenouiller"))).toEqual(["s'agenouiller", 'agenouiller']);
    expect(frenchInfinitives(verb('filer ; dérailler (fam.)'))).toEqual(['filer', 'dérailler']);
  });
});
