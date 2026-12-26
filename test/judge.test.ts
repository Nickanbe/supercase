import { expect, test } from "vitest";
import { readable } from "./judge";

/** Between ‹ and › is what the font hides. */
const left = (label: string, line: string) => {
  const hidden: number[] = []; let text = "", on = 0;
  for (const c of line) if (c === "‹") on = 1; else if (c === "›") on = 0; else { text += c; hidden.push(on); }
  return readable(text, 0, text.length, label, hidden);
};

test("a sign that shows counts in passwords and keys", () => {
  expect(left("password", "!!!!")).toBe("!!!!");
  expect(left("password", "‹hunter2›!")).toBe("!");
  expect(left("password", "‹hunter2!›")).toBe("");
  expect(left("password", "‹two words›")).toBe("");
  expect(left("api_key", "‹Zk39fjQ›==")).toBe("==");
});

test("a key may show how it starts, and nothing after that", () => {
  expect(left("api_key", "sk-‹Zk39fjQ›")).toBe("");
  expect(left("api_key", "sk-Z‹k39fjQ›")).toBe("Z");
  expect(left("api_key", "Zk‹39fjQ›")).toBe("Zk");
  expect(left("password", "sk-‹Zk39fjQ›")).toBe("sk-");
});

test("the signs around other numbers don't matter, and their digits do", () => {
  expect(left("phone_number", "(‹555›) ‹010›-‹4477›")).toBe("");
  expect(left("credit_debit_card", "‹4111 1111 1111› 1111")).toBe("1111");
  expect(left("email", "‹nick@example›.com")).toBe("com");
});
