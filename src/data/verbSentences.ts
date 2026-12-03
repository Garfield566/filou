import type { Course } from '../types';
import german from './verbs/sentences-de.json';
import english from './verbs/sentences-en.json';

/** Which form of the verb a sentence shows: the infinitive, the past (Präteritum) or the participle (Perfekt). */
export type VerbSlot = 'inf' | 'past' | 'part';

export interface VerbSentence {
  slot: VerbSlot;
  text: string;
  fr: string;
  /** The words of the form, shown in bold: « went », or « ist gegangen ». */
  words: string[];
}

/**
 * Three example sentences for every irregular verb, built by scripts/verbs/build_sentences.py (written for Filou,
 * then reviewed), each using the verb in the meaning of its French gloss.
 */
export function verbSentences(course: Course, verbName: string): VerbSentence[] {
  const all = (course.id === 'de' ? german : english) as Record<string, VerbSentence[]>;
  return all[verbName] ?? [];
}
