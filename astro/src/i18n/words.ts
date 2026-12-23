import { locales, toLocale } from "./locales";

const latin = /^\P{L}*\p{Script=Latin}/u;

/**
 * Splits text into the pieces that fade in one by one. Each piece is laid out on its own, and on an Arabic or Urdu
 * page that runs right to left, so neighbouring Latin words stay one piece: "Other Dev" came out as "Dev Other".
 */
export function wordsOf(text: string, locale: string | undefined): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (locales[toLocale(locale)].dir === "ltr") return words;
  const pieces: string[] = [];
  for (const [i, word] of words.entries()) {
    if (i > 0 && latin.test(word) && latin.test(words[i - 1] ?? "")) pieces.push(`${pieces.pop()} ${word}`);
    else pieces.push(word);
  }
  // Text that is all Latin ends in its own punctuation, which would otherwise jump to the left end.
  return pieces.length === 1 && latin.test(text) ? [`${pieces[0]}\u200e`] : pieces;
}
