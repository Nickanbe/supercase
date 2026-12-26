// What counts as hidden completely, for test/numbers.ts.
import { SECRET_STARTS } from "../src/parts/lists/secrets";

/** What of a private detail can still be read. `hidden` says it for every letter of the text, and nothing left means it is hidden completely. */
export function readable(text: string, from: number, to: number, label: string, hidden: ArrayLike<number>): string {
  // In a password or a key every sign counts. Everywhere else they are only there to read it more easily, like the brackets and dashes in a phone number.
  const counts = label === "password" || label === "api_key" ? /\S/ : /[\p{L}\p{N}]/u, value = text.slice(from, to);
  // A key may go on showing how it starts, such as sk- or eyJ. That says what kind of key it is, and nothing else.
  const start = label === "api_key" ? Math.max(0, ...SECRET_STARTS.filter((s) => value.startsWith(s)).map((s) => s.length)) : 0;
  let shown = "";
  for (let i = from + start; i < to; i++) if (counts.test(text[i]) && !hidden[i]) shown += text[i];
  return shown;
}
