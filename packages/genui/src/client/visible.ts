/**
 * What of a text the user can see. A card is untrusted, and what it puts into the message box is sent as the user's own
 * words, so characters without a shape of their own could carry instructions that the user never saw.
 */

/** Scripts where a joiner between two letters changes how they are drawn. */
const JOINING = String.raw`\p{scx=Arab}\p{scx=Syrc}\p{scx=Deva}\p{scx=Beng}\p{scx=Guru}\p{scx=Gujr}\p{scx=Orya}\p{scx=Taml}\p{scx=Telu}\p{scx=Knda}\p{scx=Mlym}\p{scx=Sinh}`
const PICTURE = String.raw`\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})?`

/** Exact sequences, each with at most one invisible character per place, because a run of them could spell something. */
const NEEDED = [
  // The flags of England, Scotland and Wales, which are the only ones in use that are spelled with tag characters.
  ...['gbeng', 'gbsct', 'gbwls'].map(name => `\u{1F3F4}${[...name].map(letter => String.fromCodePoint(0xE0000 + letter.charCodeAt(0))).join('')}\u{E007F}`),
  String.raw`${PICTURE}(?:\u200D${PICTURE})*`,
  String.raw`[0-9#*]\uFE0F\u20E3`,
  // U+200C as in Persian, and both joiners as in Hindi or Sinhala, where U+200D follows a mark.
  String.raw`(?=[\p{L}\p{M}])[${JOINING}]\u200C(?=\p{L})(?=[${JOINING}])`,
  String.raw`(?=\p{M})[${JOINING}]\u200D(?=\p{L})(?=[${JOINING}])`,
].join('|')

// Default_Ignorable_Code_Point adds what is invisible but no format character, such as variation selectors and fillers.
const HIDDEN = new RegExp(String.raw`(${NEEDED})|(?![\n\t])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]`, 'gu')

/** `text` without its invisible characters, except those that the text around them needs. */
export const visible = (text: string): string =>
  // Every kind of line break becomes a plain one, so that removing it does not join two words.
  text.replace(/\r\n?|[\u0085\u2028\u2029]/gu, '\n').replace(HIDDEN, (_match, needed?: string) => needed ?? '')
