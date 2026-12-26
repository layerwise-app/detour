/** A headline that never breaks "5-year-old" and closes the gap the font leaves between a digit and a hyphen. */
export function Headline({ text }: { text: string }) {
  return text.split(/(\S+-\S+)/).map((part, i) =>
    i % 2 ? <span key={i} className='whole'>{part.split(/(?<=\d)(-)/).map((bit, j) => (bit === '-' ? <span key={j} className='tuck'>-</span> : bit))}</span> : part
  );
}
