// The repository's own guides (Markdown files), read into headings and lines, and changed one line at a time.
// The page shows these same files. There is no second copy of a rule anywhere.
import * as store from "./store.js";
import { el } from "./helpers.js";
import { library } from "./data.js";

const CHANNEL_FILES = ["README.md", "how-it-is-made.md", "style.md", "voice.md"];
const kept = new Map(); // path -> { text, doc }, so that a file is read again only when it changed

export function docAt(path) {
  const text = store.textAt(path);
  if (text === undefined) return null;
  if (kept.get(path)?.text !== text) kept.set(path, { text, doc: readDoc(path, text) });
  return kept.get(path).doc;
}
export const channelDocs = channel => CHANNEL_FILES.map(name => docAt(`channels/${channel.s}/${name}`)).filter(Boolean);

// What every channel shares, in the order the repository's first guide names the files.
export function sharedDocs(channel) {
  const isOthers = path => channel && library.channels.some(one => one !== channel && path.endsWith(`-${one.s}.md`));
  const first = `${store.textAt("AGENTS.md") ?? ""}\n${store.textAt("README.md") ?? ""}`;
  const place = path => (first.indexOf(path) + 1) || (first.indexOf(path.replace(/^common\//, "")) + 1) || 1e9;
  return store.guidePaths().filter(path => !path.startsWith("channels/") && !isOthers(path) && path !== "README.md" && !/README\.md$/.test(path.replace(/^(common\/)?writing\//, ""))
    && (!/^(common\/)?docs\//.test(path) || place(path) < 1e9))
    .sort((a, b) => place(a) - place(b) || (a < b ? -1 : 1)).map(docAt);
}

/* ---------- reading: sections (a heading and what stands under it), each with lines ---------- */
function readDoc(path, text) {
  const rows = text.split("\n");
  const sections = [{ level: 1, name: "", key: "", rows: [], at: 0, raw: [] }];
  let title = "";
  const above = []; // the headings a heading stands under
  for (let at = 0; at < rows.length;) {
    const row = rows[at];
    const from = at;
    const until = test => { while (at < rows.length && test(rows[at])) at++; return rows.slice(from, at); };
    const heading = /^(#{1,6})\s+(.*)$/.exec(row);
    if (heading) {
      at++;
      const level = heading[1].length, name = heading[2].trim();
      if (!title && level === 1) { title = name; sections[0].raw = [row]; sections[0].at = from; continue; }
      if (/^log\b/i.test(name) && level === 2) break; // the history of a file is not a rule
      above.length = level;
      above[level - 1] = name;
      sections.push({ level, name, key: above.filter(Boolean).join("/"), rows: [], at: from, raw: [row] });
    } else if (/^\s*(<!--.*)?$/.test(row)) at++;
    else if (/^\s*```/.test(row)) {
      at++;
      while (at < rows.length && !/^\s*```/.test(rows[at])) at++;
      at++;
      add({ kind: "code", words: rows.slice(from + 1, at - 1).join("\n"), raw: rows.slice(from, at) });
    } else if (/^\s*\|/.test(row)) {
      at++;
      const isHead = /^\s*\|[\s:|-]+\|?\s*$/.test(rows[at] ?? "");
      if (!/^[\s:|-]+$/.test(row)) add({ kind: isHead ? "table-head" : "row", words: row.trim().replace(/^\||\|$/g, ""), raw: [row] });
    } else {
      const mark = /^(\s*)([-*]|\d+[.)])\s+/.exec(row);
      at++;
      if (mark) until(next => next.trim() && /^\s{2,}/.test(next) && !/^\s*([-*]|\d+[.)])\s+/.test(next));
      else until(next => next.trim() && !/^\s*([-*]\s|\d+[.)]\s|#|\||```|<!--)/.test(next));
      const raw = rows.slice(from, at);
      let words = raw.map((one, index) => index ? one.trim() : one.slice(mark?.[0].length ?? 0)).join(" ").trim();
      const tail = /\s*\[[^\][]*;\s*20\d\d-[^\][]*\]$/.exec(words)?.[0] ?? ""; // where a rule comes from: it stays in the file
      words = words.slice(0, words.length - tail.length);
      const isMain = /^\*\*[^*]+\*\*$/.test(words);
      if (isMain) words = words.slice(2, -2);
      add({ kind: mark ? "point" : "words", mark: mark?.[0] ?? "", number: /^\d/.test(mark?.[2] ?? "") ? mark[2] : "", deep: (mark?.[1].length ?? 0) > 1, words, tail, isMain, isOpen: words.startsWith("NOT DECIDED"), raw });
    }
    function add(line) { sections.at(-1).rows.push({ ...line, at: from, id: `${from}:${line.raw[0]}` }); }
  }
  return { path, title: title.replace(/\s*\([^()]*20\d\d[^()]*\)/g, "") || path.split("/").at(-1), sections };
}
// A heading and everything under it.
export function under(doc, key) {
  const start = doc.sections.findIndex(section => section.key === key);
  if (start < 0) return [];
  const end = doc.sections.findIndex((section, index) => index > start && section.level <= doc.sections[start].level);
  return doc.sections.slice(start, end < 0 ? undefined : end);
}
export const linesOf = sections => sections.flatMap(section => section.rows);

/* ---------- showing: bold, code and links, all as plain words otherwise ---------- */
export function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/).filter(Boolean).map(part => {
    if (/^\*\*.+\*\*$/.test(part)) return el("b", {}, part.slice(2, -2));
    if (/^`.+`$/.test(part)) return el("code", {}, part.slice(1, -1));
    const [, name, address] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part) ?? [];
    return name ? address.startsWith("https://") ? el("a", { href: address, target: "_blank", rel: "noopener noreferrer", onclick: event => event.stopPropagation() }, name) : name : part;
  });
}
export const plainWords = text => text.replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1");

/* ---------- changing: always "these lines become those", so a change somewhere else in the file stays ---------- */
export const writeLine = (line, words, isMain = line.isMain) => line.kind === "row" || line.kind === "table-head" ? [`| ${words.replace(/\s*\n\s*/g, " ")} |`]
  : line.kind === "code" ? [line.raw[0], ...words.split("\n"), line.raw.at(-1)]
  : [line.mark + (isMain ? `**${oneLine(words)}**` : oneLine(words)) + line.tail];
const oneLine = words => words.replace(/\s*\n\s*/g, " ").trim();

export const swapLines = (before, after, near) => text => {
  const rows = text.split("\n");
  const places = rows.map((_, at) => at).filter(at => before.every((row, index) => rows[at + index] === row));
  if (!places.length) return null; // somebody changed these very lines
  const at = places.sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
  rows.splice(at, before.length, ...after);
  return rows.join("\n");
};
