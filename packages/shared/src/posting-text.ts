/** A posting's text without the empty lines web pages leave in it: none before a bullet, one between paragraphs. */
export const tidyText = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+\n/g, '\n')
    .replace(/\n{2,}(?=[^\S\n]*[•●▪◦‣·*–-][^\S\n])/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
