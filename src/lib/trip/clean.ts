/**
 * People paste things. Text keeps its words and loses tags, scripts, control
 * characters, and invisible direction tricks. React escapes on output as well;
 * this keeps the stored data clean for emails, calendars, and exports.
 */
export function cleanText(value: unknown, max = 2000): string {
  if (typeof value !== 'string') return '';
  let text = value.normalize('NFC');
  for (let before = ''; before !== text; ) {
    before = text;
    text = text
      .replace(/<(script|style|iframe|object|svg|math|template)\b[\s\S]*?(<\/\1\s*>|$)/gi, '')
      .replace(/<!--[\s\S]*?(-->|$)/g, '')
      .replace(/<\/?[a-z][^<>]*(>|$)/gi, '')
      .replace(/\b(java|vb)script\s*:/gi, '');
  }
  return text
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/\r\n?/g, '\n')
    .slice(0, max)
    .trim();
}

export const cleanLine = (value: unknown, max = 160) => cleanText(value, max * 2).replace(/\s+/g, ' ').slice(0, max);
