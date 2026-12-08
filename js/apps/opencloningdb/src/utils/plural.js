/** The count and the word, in plural if count is not 1, e.g. plural(2, 'sample') is '2 samples'. */
export default function plural(count, word, pluralWord = `${word}s`) {
  return `${count} ${count === 1 ? word : pluralWord}`;
}
