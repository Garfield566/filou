import { describe, expect, it } from 'vitest';
import { courses } from './courses';
import { verbSentences } from './verbSentences';
import { verbItems } from '../lib/verbs';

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
