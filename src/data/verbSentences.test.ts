import { describe, expect, it } from 'vitest';
import { courses } from './courses';
import { verbSentences } from './verbSentences';
import { markWords, verbItems } from '../lib/verbs';

const words = (text: string) => text.toLowerCase().match(/[\p{L}'’-]+/gu) ?? [];

describe.each(courses.map((course) => [course.label, course] as const))('%s verb sentences', (_, course) => {
  it('gives every verb a sentence with its infinitive, its past and its participle', () => {
    for (const item of verbItems(course)) {
      const verb = item.verb!;
      const sentences = verbSentences(course, verb.name);
      expect(sentences.map((sentence) => sentence.slot), verb.name).toEqual(['inf', 'past', 'part']);
      const expected = [verb.name, verb.forms.at(-2)!, verb.forms.at(-1)!];
      sentences.forEach((sentence, index) => {
        expect(sentence.words.join(' ')).toBe(expected[index]);
        for (const word of sentence.words) expect(words(sentence.text), sentence.text).toContain(word.toLowerCase());
        expect(sentence.fr.trim().length).toBeGreaterThan(0);
      });
    }
  });
});

describe.each(courses.map((course) => [course.label, course] as const))('%s marked verbs', (_, course) => {
  it('marks every word of the form, and only one place for each', () => {
    for (const item of verbItems(course)) {
      for (const sentence of verbSentences(course, item.verb!.name)) {
        const spans = markWords(sentence.text, sentence.words);
        expect(spans.map(([start, end]) => sentence.text.slice(start, end).toLowerCase()), sentence.text).toEqual(sentence.words.map((word) => word.toLowerCase()));
        for (const word of sentence.words) {
          expect(words(sentence.text).filter((each) => each === word.toLowerCase()).length, `${sentence.text}: ${word}`).toBe(1);
        }
      }
    }
  });
});
