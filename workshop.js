// How a channel is made, read from the repository's own guides: the channel's files first, then the ones every channel shares.
// Same headings and same order as in the files. A change here is a change in that file.
import { button, el, icon, writingBox } from "./helpers.js";
import { changeFile, colourOf, library, lookOf } from "./data.js";
import { channelDocs, docAt, inline, linesOf, plainWords, sharedDocs, under, writeLine } from "./docs.js";
import { face } from "./notes.js";
import { drawSheet, openSheet } from "./sheet.js";

// Thai names for the headings the files use most. Any other heading shows as it is written.
const NAMES = { Writing: "เขียนบท", "Video engine": "เอนจินวิดีโอ", format: "รูปแบบ", story: "โครงเรื่อง", tone: "น้ำเสียง", ending: "ตอนจบ", limits: "ข้อห้าม", facts: "ข้อมูลจริง", examples: "บทตัวอย่าง",
  state: "ถึงไหนแล้ว", look: "ภาพ", cast: "คนและฉาก", voices: "เสียงพากย์", movement: "การเคลื่อนไหว", camera: "กล้อง", sound: "เสียงประกอบ", subtitles: "ซับ", reuse: "ใช้ซ้ำ", recipe: "ขั้นตอนและไฟล์" };
const HALF = { Writing: "writing", "Video engine": "engine" };
const nameOf = name => NAMES[name] ?? name;
const halfOf = key => HALF[key.split("/").find(name => HALF[name])] ?? "writing";

/* ---------- in the kit ---------- */
export function workshopView(channel) {
  const docs = channelDocs(channel);
  const halves = docs.flatMap(doc => doc.sections.filter(section => section.level === 2 && HALF[section.name]).map(section => half(channel, doc, section)));
  const others = docs.filter(doc => !doc.sections.some(section => section.level === 2 && HALF[section.name]));
  return el("section", { className: "workshop", id: "workshop", ...lookOf(channel) },
    el("h2", {}, "วิธีทำคลิป"), halves.length > 0 && el("div", { className: "halves" }, halves),
    el("div", { className: "writing-half files" }, docList("ไฟล์ของช่องนี้", others, channel), docList("ของทุกช่อง อ่านตามลำดับนี้", sharedDocs(channel), channel)));
}
const docList = (name, docs, channel) => docs.length > 0 && el("div", {}, el("h3", {}, name),
  docs.map(doc => button([doc.title, icon("more")], () => openDoc(doc.path, { channel }), "shared-button")));

const half = (channel, doc, section) => el("div", { className: HALF[section.name] + "-half" }, el("h3", {}, nameOf(section.name)),
  el("div", { className: "topics" }, under(doc, section.key).filter(one => one.rows.length).map(topic =>
    el("button", { type: "button", className: "topic " + topic.name, "data-key": `${halfOf(topic.key)}/${doc.path}/${topic.key}`, onclick: () => openDoc(doc.path, { channel, key: topic.key }) },
      el("span", { className: "label" }, nameOf(topic.name)),
      el("span", { className: "own" }, topic.rows.map(line => el("span", { className: line.isOpen ? "one undecided" : "one" }, inline(line.words))))))));

/* ---------- the paper that comes up: a file, or one heading of it ---------- */
let openLine = "";
let picked = ""; // the heading picked at the top, "" for the whole file

export function openDoc(path, { channel, key, line } = {}) {
  openLine = line?.id ?? "";
  picked = "";
  openSheet(`${halfOf(key ?? "")}/${path}/${key ?? ""}`, () => {
    const doc = docAt(path);
    if (!doc) return null;
    const shown = key ? under(doc, key) : doc.sections;
    const tops = key ? [] : doc.sections.filter(section => section.level === 2);
    const pick = (to, name) => el("button", { type: "button", "aria-pressed": String(picked === to), "aria-label": name, onclick: () => {
      picked = to;
      drawSheet();
    } }, name);
    return [
      channel && el("div", { className: "sheet-tape", style: colourOf(channel) }, face(channel), el("span", {}, channel.n)),
      el("h2", { className: "hand" }, key ? nameOf(shown[0]?.name ?? "") : doc.title),
      tops.length > 2 && tops.length < 16 && el("div", { className: "topic-picks" }, pick("", "ทั้งหมด"), tops.map(top => pick(top.key, nameOf(top.name)))),
      (picked && !key ? under(doc, picked) : shown).map((section, index) => el("section", { className: "topic-rules" },
        section.name && !(key && index === 0) && el("h3", { className: "level-" + section.level }, nameOf(section.name)),
        section.rows.map(one => lineRow(doc, one)),
        (section.rows.some(one => one.kind === "point") || key && index === 0) && newLine(doc, section))),
      el("p", { className: "source" }, doc.path),
    ];
  });
  document.querySelector(".rule.is-open")?.scrollIntoView({ block: "center" });
}

const show = line => line.kind === "code" ? el("pre", {}, line.words)
  : ["row", "table-head"].includes(line.kind) ? el("span", { className: "cells" }, line.words.split(/(?<!\\)\|/).map(cell => el("span", {}, inline(cell.trim()))))
  : el("span", {}, line.number && line.number + " ", inline(line.words));

// A tap opens a line for writing.
function lineRow(doc, line) {
  if (line.kind === "table-head" && !line.words.replace(/[|\s]/g, "")) return null;
  const look = `rule ${line.kind}` + (line.isMain ? " main" : "") + (line.isOpen ? " undecided" : "") + (line.deep ? " deep" : "");
  if (line.id !== openLine) return el("div", { className: look, role: "button", tabIndex: 0, onclick: open, onkeydown: event => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); open(); } } }, show(line));
  function open() {
    if (getSelection()?.toString()) return; // words are being picked to copy
    openLine = line.id;
    drawSheet();
  }
  const change = (after, message) => changeFile(doc.path, line.raw, after, line.at, message);
  return el("div", { className: look + " is-open" },
    writingBox("กฎ", line.words, (words, box) => {
      if (!words) box.value = line.words; // an emptied box is not a removed rule
      else if (words !== line.words) change(writeLine(line, words), "บันทึกแล้ว");
    }),
    el("div", { className: "rule-foot" },
      line.kind === "point" && button([icon("pin"), line.isMain ? "เลิกปักหมุด" : "ปักหมุด"], () => change(writeLine(line, line.words.replace(/\*\*/g, ""), !line.isMain), line.isMain ? "เลิกปักหมุดแล้ว" : "ปักหมุดแล้ว"), "quiet"),
      button([icon("close"), "ทิ้ง"], () => change([], "ทิ้งแล้ว"), "quiet")));
}

const newLine = (doc, section) => writingBox("เพิ่มกฎ", "", async (words, box) => {
  const last = section.rows.at(-1);
  const before = last?.raw ?? section.raw;
  if (words && await changeFile(doc.path, before, [...before, "- " + words.replace(/\s*\n\s*/g, " ")], last?.at ?? section.at, "เพิ่มแล้ว")) box.value = "";
}, "new-rule");

/* ---------- for the search ---------- */
export const ruleEntries = () => [...library.channels.flatMap(channel => channelDocs(channel).map(doc => [doc, channel])), ...sharedDocs().map(doc => [doc])].flatMap(([doc, channel]) =>
  doc.sections.flatMap(section => section.rows.map(line => ({
    channel, name: `${doc.title} ${nameOf(section.name)}`, english: section.key, text: plainWords(line.words),
    also: `rules how made order วิธีทำ กฎ สั่ง ${doc.path}`, open: () => openDoc(doc.path, { channel, key: section.key || undefined, line }),
  }))));
