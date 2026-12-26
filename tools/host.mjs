// The headers in vercel.json, for everything else that serves the finished page: the preview server and the tests.
// With WEBSITE=../my-site they come from that website instead, to test the copy in its folder "supercase".
import { readFileSync } from "node:fs";

/** @type {{ source: string, headers: { key: string, value: string }[] }[]} */
export const RULES = JSON.parse(readFileSync(`${process.env.WEBSITE ?? "."}/vercel.json`, "utf8")).headers;

/** @param {string} path @returns {Record<string, string>} */
export const headersFor = (path) => Object.fromEntries(RULES.filter((r) => new RegExp(`^${r.source}$`).test(path)).flatMap((r) => r.headers.map((h) => [h.key.toLowerCase(), h.value])));
