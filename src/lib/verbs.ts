import {
  ENGLISH_FORM_LABELS,
  GERMAN_FORM_LABELS,
  englishVerbFamilies,
  germanVerbFamilies,
} from '../data/irregularVerbs';
import { verbSentences, type VerbSentence } from '../data/verbSentences';
import type { Course, Exercise, IrregularVerb, Item, VerbFamily } from '../types';
import { tokenize } from './grade';
import { recall, type Memory } from './memory';
import { shuffle, type Rng } from './random';

const SESSION_VERBS = 8;
const REVIEW_VERBS = 12;
const STRONG_HALF_LIFE = 7;
const WEAK_HALF_LIFE = 1;

export function verbFamilies(course: Course): VerbFamily[] {
  return course.id === 'de' ? germanVerbFamilies : englishVerbFamilies;
}

export function formLabels(course: Course): string[] {
  return course.id === 'de' ? GERMAN_FORM_LABELS : ENGLISH_FORM_LABELS;
}

/**
 * What an exercise shows of a verb: its French meaning only, so that the verb itself must be recalled. When two verbs
 * share a meaning (hit and strike: frapper), their first letters tell them apart.
 */
export function verbCue(course: Course, verb: IrregularVerb): string {
  const twins = verbFamilies(course).flatMap((family) => family.verbs).filter((other) => other.fr === verb.fr);
  if (twins.length < 2) return verb.fr;
  // As few letters as needed: strike and smite share their s.
  let size = 1;
  while (twins.some((other) => other !== verb && other.name.startsWith(verb.name.slice(0, size)))) size++;
  return `${verb.fr} (${verb.name.slice(0, size)}…)`;
}

/** All of a verb's principal parts, read aloud and shown as the full answer. */
export function spokenVerb(verb: IrregularVerb): string {
  return `${verb.name}, ${verb.forms.join(', ')}`;
}

export function verbItem(course: Course, verb: IrregularVerb): Item {
  return { id: `${course.id}:v:${verb.name}`, type: 'verb', target: spokenVerb(verb), fr: verb.fr, alt: [], verb };
}

export function verbItems(course: Course): Item[] {
  return verbFamilies(course).flatMap((family) => family.verbs.map((verb) => verbItem(course, verb)));
}

function otherForms(item: Item, index: number, pool: Item[], rng: Rng): string[] {
  const verb = item.verb!;
  const answer = verb.forms[index];
  const seen = new Set([answer]);
  const picked: string[] = [];
  const add = (form: string) => {
    if (!seen.has(form) && picked.length < 3) {
      seen.add(form);
      picked.push(form);
    }
  };
  verb.forms.forEach(add);
  add(verb.name);
  for (const other of shuffle(pool, rng)) add(other.verb!.forms[index]);
  return picked;
}

function chooseForm(course: Course, item: Item, index: number, pool: Item[], rng: Rng): Exercise {
  const verb = item.verb!;
  const answer = verb.forms[index];
  return {
    kind: 'choice',
    itemIds: [item.id],
    prompt: `Quel est le ${formLabels(course)[index]} du verbe qui veut dire :`,
    shown: verbCue(course, verb),
    shownIsTarget: false,
    audio: item.target,
    options: shuffle([answer, ...otherForms(item, index, pool, rng)], rng),
    answer,
    why: item.target,
  };
}

function typeForm(course: Course, item: Item, index: number): Exercise {
  const verb = item.verb!;
  return {
    kind: 'type',
    itemIds: [item.id],
    prompt: `Écris le ${formLabels(course)[index]} du verbe qui veut dire :`,
    shown: verbCue(course, verb),
    audio: item.target,
    autoplay: false,
    answers: [verb.forms[index], ...(verb.variants?.[index] ?? [])],
    why: item.target,
    strict: true,
  };
}

function typeAllForms(course: Course, item: Item): Exercise {
  const verb = item.verb!;
  return {
    kind: 'type',
    itemIds: [item.id],
    prompt: `Écris : infinitif, ${formLabels(course).join(', ')}`,
    shown: verbCue(course, verb),
    audio: item.target,
    autoplay: false,
    answers: allFormsAnswers(verb),
    why: item.target,
    strict: true,
  };
}

/**
 * Every accepted way of writing the infinitive and all the forms, since the infinitive is no longer shown: the usual
 * spellings, or one form in another standard spelling.
 */
function allFormsAnswers(verb: IrregularVerb): string[] {
  const answers = [[verb.name, ...verb.forms].join(' ')];
  verb.forms.forEach((_, index) => {
    for (const variant of verb.variants?.[index] ?? []) {
      answers.push([verb.name, ...verb.forms.map((form, position) => (position === index ? variant : form))].join(' '));
    }
  });
  return answers;
}

/**
 * Where the words of a verb form are in a sentence, each found as a whole word after the previous one:
 * [start, end] for each word found.
 */
export function markWords(text: string, words: string[]): [number, number][] {
  const spans: [number, number][] = [];
  let from = 0;
  for (const word of words) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = new RegExp(`(?<!\\p{L})${escaped}(?!\\p{L})`, 'iu').exec(text.slice(from));
    if (!found) continue;
    spans.push([from + found.index, from + found.index + word.length]);
    from = from + found.index + word.length;
  }
  return spans;
}

/**
 * Every French infinitive accepted for a verb: each meaning of its gloss (« jeter, lancer »), without the notes in
 * brackets, and without the reflexive pronoun as well (« se pencher » or « pencher »).
 */
export function frenchInfinitives(verb: IrregularVerb): string[] {
  const meanings = verb.fr
    .split(/[,;]/)
    .map((meaning) => meaning.replace(/\([^)]*\)/g, '').trim())
    .filter(Boolean);
  const bare = meanings.flatMap((meaning) => {
    const match = /^(?:se |s')(.+)$/.exec(meaning);
    return match ? [match[1]] : [];
  });
  return [...new Set([...meanings, ...bare])];
}

const pickSentence = (course: Course, verb: IrregularVerb, rng: Rng): VerbSentence | undefined => {
  const sentences = verbSentences(course, verb.name);
  return sentences.length ? sentences[Math.floor(rng() * sentences.length)] : undefined;
};

/** A sentence with the verb in bold, in any of its forms: write its infinitive in French. */
export function translateVerb(course: Course, item: Item, rng: Rng = Math.random): Exercise | undefined {
  const verb = item.verb!;
  const sentence = pickSentence(course, verb, rng);
  if (!sentence) return undefined;
  return {
    kind: 'type',
    itemIds: [item.id],
    prompt: 'Écris en français l\'infinitif du verbe en couleur',
    shown: sentence.text,
    shownIsTarget: true,
    marked: sentence.words,
    audio: sentence.text,
    autoplay: false,
    answers: frenchInfinitives(verb),
    why: `${item.target} : ${verb.fr}. ${sentence.fr}`,
  };
}

const OTHER_VERB_DECOYS = 3;

/** The word of a verb's form that changes from one verb to another: the participle of « hat gegessen », the verb of « stand auf ». */
function slotWord(verb: IrregularVerb, slot: VerbSentence['slot']): string {
  if (slot === 'inf') return verb.name;
  // The verb before its particle (« stand auf »), the participle after its auxiliary (« ist aufgestanden »).
  if (slot === 'past') return verb.forms[verb.forms.length - 2].split(' ')[0];
  return verb.forms[verb.forms.length - 1].split(' ').at(-1)!;
}

/**
 * The wrong words slipped into the bank of a verb sentence: the same form of other verbs, so that the verb must be
 * known and not guessed from where it stands, and one other form of the verb itself. That form is never another
 * tense of the sentence: with « have » and « driven », « drove » would make another correct sentence (« I never drove
 * a lorry » for « Je n'ai jamais conduit de camion »), so a sentence in the past gets the infinitive. Verbs sharing
 * a meaning are left out for the same reason.
 */
export function verbDecoys(course: Course, verb: IrregularVerb, sentence: VerbSentence, rng: Rng): string[] {
  const taken = new Set(tokenize(sentence.text).map((word) => word.toLowerCase()));
  const meanings = new Set(frenchInfinitives(verb));
  const picked: string[] = [];
  const add = (word: string) => {
    if (word.includes(' ') || taken.has(word.toLowerCase())) return;
    taken.add(word.toLowerCase());
    picked.push(word);
  };
  add(sentence.slot === 'inf' ? slotWord(verb, 'past') : verb.name);
  const others = verbFamilies(course)
    .flatMap((family) => family.verbs)
    .filter((other) => other.name !== verb.name && !frenchInfinitives(other).some((meaning) => meanings.has(meaning)));
  for (const other of shuffle(others, rng)) {
    if (picked.length > OTHER_VERB_DECOYS) break;
    add(slotWord(other, sentence.slot));
  }
  return picked;
}

/** The French of a sentence: put its words back in order, with wrong verbs among them. */
export function buildVerbSentence(course: Course, item: Item, rng: Rng = Math.random): Exercise | undefined {
  const verb = item.verb!;
  const sentence = pickSentence(course, verb, rng);
  if (!sentence) return undefined;
  const words = tokenize(sentence.text);
  const decoy = verbDecoys(course, verb, sentence, rng);
  return {
    kind: 'arrange',
    itemIds: [item.id],
    prompt: 'Construis la phrase',
    shown: sentence.fr,
    shownIsTarget: false,
    audio: sentence.text,
    autoplay: false,
    bank: shuffle([...words, ...decoy], rng),
    answers: [sentence.text],
    why: `${sentence.text} (${item.target})`,
  };
}

/**
 * The practice of a lesson of the verbs path: for each verb, one question on a form (chosen, or written) and one on a
 * sentence (its verb translated, or the sentence built), in turn; to close, all the forms of the first two verbs.
 * The lesson's table comes before it.
 */
export function verbLessonPractice(course: Course, items: Item[], pool: Item[], rng: Rng = Math.random): Exercise[] {
  const practice = items.flatMap((item, index) => {
    const verb = item.verb!;
    const form =
      index % 2 === 0 ? chooseForm(course, item, Math.floor(rng() * verb.forms.length), pool, rng) : typeForm(course, item, verb.forms.length - 1);
    const sentence = index % 2 === 0 ? translateVerb(course, item, rng) : buildVerbSentence(course, item, rng);
    return sentence ? [form, sentence] : [form];
  });
  return [...practice, ...items.slice(0, 2).map((item) => typeAllForms(course, item))];
}

/**
 * Difficulty rises with memory: pick one form or translate the verb of a sentence, then type one form or build a
 * sentence, then type all the forms.
 */
export function verbExercise(course: Course, item: Item, memory: Memory, rng: Rng = Math.random): Exercise {
  const halfLife = memory[item.id]?.halfLifeDays ?? 0;
  const pool = verbItems(course);
  const index = Math.floor(rng() * item.verb!.forms.length);
  if (halfLife >= STRONG_HALF_LIFE) return typeAllForms(course, item);
  const withSentence = rng() < 0.5;
  if (halfLife >= WEAK_HALF_LIFE) return (withSentence && buildVerbSentence(course, item, rng)) || typeForm(course, item, index);
  return (withSentence && translateVerb(course, item, rng)) || chooseForm(course, item, index, pool, rng);
}

const weakestFirst = (memory: Memory, now: number) => (a: Item, b: Item) => {
  const left = memory[a.id] ? recall(memory[a.id], now) : -1;
  const right = memory[b.id] ? recall(memory[b.id], now) : -1;
  return left - right;
};

/** Teaches a family's least known verbs: the table first, then every form in turn. */
export function buildVerbSession(
  course: Course,
  familyId: string,
  memory: Memory,
  now: number,
  rng: Rng = Math.random,
): Exercise[] {
  const family = verbFamilies(course).find((item) => item.id === familyId)!;
  const items = family.verbs
    .map((verb) => verbItem(course, verb))
    .sort(weakestFirst(memory, now))
    .slice(0, SESSION_VERBS);
  const pool = verbItems(course);

  const practice = shuffle(items, rng).flatMap((item) => {
    const last = item.verb!.forms.length - 1;
    return [chooseForm(course, item, 0, pool, rng), typeForm(course, item, last)];
  });
  return [{ kind: 'verbs', family }, ...practice];
}

/** Mixes verbs from every family, starting with the unseen and the fading. */
export function buildVerbReview(course: Course, memory: Memory, now: number, rng: Rng = Math.random): Exercise[] {
  return shuffle(verbItems(course), rng)
    .sort(weakestFirst(memory, now))
    .slice(0, REVIEW_VERBS)
    .map((item) => verbExercise(course, item, memory, rng));
}

/** How many of a family's verbs are currently remembered. */
export function familyProgress(course: Course, family: VerbFamily, memory: Memory, now: number): number {
  return family.verbs.filter((verb) => {
    const known = memory[verbItem(course, verb).id];
    return known !== undefined && recall(known, now) >= 0.5;
  }).length;
}
