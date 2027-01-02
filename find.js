// The search. Every text on the page is one entry with a name, in Thai and in English, and the answer can be copied or opened where it is.
import { around, button, el, marked, matches, nearlyMatches, plain, searchWords, textRow, thaiDay } from "./helpers.js";
import { STAGES, colourOf, library, live } from "./data.js";
import { GUIDES, guideContent, openGuide } from "./guides.js";
import { kitTexts, showKitText } from "./kit.js";
import { makingRow, makingVideos, developmentRows, renderDevelopment } from "./making.js";
import { face, noteRow } from "./notes.js";
import { addDays, comingPosts, openPlan, planRow, rhythmWords, today } from "./plan.js";
import { ruleEntries } from "./workshop.js";
import { STATUS, openVideo, placeName, postedWords, uploadFields, videoItem } from "./videos.js";

/* ---------- everything that can be found ----------
   name and english: what it is called, also: other words for it, text: what it says, open: shows it in its place. */
const channelWords = channel => channel ? [channel.n, channel.en, channel.s, ...Object.values(channel.liveProfiles ?? {}).filter(p => p.status === "verified").flatMap(p => [p.name, p.handle])].join(" ") : "no channel ยังไม่มีช่อง";
const ALSO = [[/description|bio/, "คำอธิบาย"], [/keyword/, "คีย์เวิร์ด"], [/comment/, "คอมเมนต์ ปักหมุด pinned first"], [/title/, "ชื่อคลิป"], [/playlist/, "เพลย์ลิสต์"], [/caption/, "แคปชั่น"]];
const otherWords = english => ALSO.filter(([pattern]) => pattern.test(english)).map(([, words]) => words).join(" ");

const kitEntries = () => library.channels.flatMap(channel => kitTexts(channel).map(([name, english, text]) =>
  ({ channel, name, english, also: "kit " + otherWords(english), text, open: () => showKitText(channel, english) })));

const videoEntries = () => [...library.videos, ...library.highlights].flatMap(video => {
  const kind = video.parent ? `highlight ไฮไลต์ ${video.parent.name}` : "video คลิป";
  const about = `${video.name} ${video.about} ${kind} ${video.wide ? "film long ยาว" : "short shorts"} ${video.status} ${STATUS[video.status]}`;
  return [
    { channel: video.channel, name: video.name, english: "", also: about, text: "", video },
    ...video.uploads.flatMap(upload => uploadFields(upload).map(([name, english, text]) => ({
      channel: video.channel, name: `${name} ${video.name}`, english, also: `${about} ${upload.title} ${placeName(upload)} ${postedWords(upload, video)} ${otherWords(english)}`, text, open: () => openVideo(video) }))),
  ];
});

const noteEntries = () => live.notes.map(note => ({ channel: note.channel, name: STAGES[note.stage], english: note.stage, also: "idea ideas note ไอเดีย", text: `${note.text}\n${note.note}\n${note.from}`, note }));

const makingEntries = () => makingVideos().map(making => ({ channel: making.channel, name: making.title, english: "", text: making.note ?? "", making,
  also: making.step === "Approved" ? "approved ผ่านแล้ว " + making.order : "being made making กำลังทำ " + making.step }));

const postEntries = () => {
  const near = { [today()]: "today วันนี้", [addDays(today(), 1)]: "tomorrow พรุ่งนี้" };
  const byDay = new Map();
  for (const post of comingPosts()) {
    const key = post.channel.s + post.at.slice(0, 10);
    byDay.set(key, [...byDay.get(key) ?? [], post]);
  }
  return [...byDay.values()].map(posts => {
    const { channel, at } = posts[0];
    const day = at.slice(0, 10);
    return { channel, name: `ลง ${near[day]?.split(" ")[1] ?? ""} ${thaiDay(at)}`, english: "posts", also: `post posting plan schedule แผน ${near[day] ?? ""} ${day}`, text: posts.map(post => post.at.slice(11, 16)).join(", "), open: () => openPlan(channel) };
  });
};

const planEntries = () => library.channels.filter(channel => live.plan.has(channel.s)).map(channel =>
  ({ channel, name: "แผน", english: "rhythm", also: "plan schedule จังหวะ " + channel.n, text: `${rhythmWords(channel)} ${live.plan.get(channel.s).words}`, plan: channel }));

const guideEntries = () => Object.entries(GUIDES).flatMap(([id, title]) => {
  const parts = [{ name: title, text: "" }];
  for (const child of guideContent(id).flat(Infinity).filter(part => part?.tagName)) {
    if (child.tagName === "H2") parts.push({ name: child.textContent, text: "" });
    else parts.at(-1).text += child.textContent.trim() + "\n";
  }
  return parts.filter(part => part.text.trim()).map(part => ({ name: part.name, english: "", also: "how to order rules guide คู่มือ", text: part.text.trim(), open: () => openGuide(id) }));
});

const plotEntries=()=>developmentRows().map(plot=>({channel:live.notes.find(note=>note.id===plot.id)?.channel,name:plot.title,english:"Plot",text:plot.state,also:"plot พล็อต โครงเรื่อง",plot}));
const everything = () => [postEntries, planEntries, kitEntries, videoEntries, plotEntries, noteEntries, makingEntries, guideEntries, ruleEntries].flatMap(entries => entries());

/* ---------- finding ---------- */
const FILLER = new Set("a an the of in on for to is are was my me i s what whats which when where who how show find get give every all do does and with from".split(" "));

// "Name's English description" looks for name, english and description.
export function wordsOf(query) {
  const words = searchWords(query.replace(/['’]s\b/gi, " ").replace(/[“”"?!,:]/g, " "));
  const useful = words.filter(word => !FILLER.has(word));
  return useful.length ? useful : words;
}

const nameOf = entry => `${channelWords(entry.channel)} ${entry.name} ${entry.english} ${entry.also}`;

// A word in the name of a thing counts more than one inside its text. A shorter name is a closer answer.
function score(entry, words) {
  const name = plain(nameOf(entry));
  const own = plain(`${entry.name} ${entry.english}`);
  return words.reduce((sum, word) => sum + (own.includes(word) ? 4 : name.includes(word) ? 3 : 1), 0) - own.length / 100;
}

export function find(query) {
  const words = wordsOf(query);
  if (!words.length) return { words, entries: [], close: false };
  const all = everything();
  const having = test => all.filter(entry => test(`${nameOf(entry)}\n${entry.text}`, words));
  const exact = having(matches);
  const entries = exact.length ? exact : having(nearlyMatches);
  return { words, close: !exact.length, entries: entries.map(entry => [score(entry, words), entry]).sort((a, b) => b[0] - a[0]).map(([, entry]) => entry) };
}

/* ---------- the answers ---------- */
const MOST = 60;

export function answersView(query) {
  const { words, entries } = find(query);
  if (!words.length) return [];
  if (!entries.length) return el("p", { className: "empty" }, "ไม่เจอ");
  return el("div", { className: "paper answers" }, entries.slice(0, MOST).map(entry => answer(entry, words)));
}

function answer(entry, words) {
  if (entry.note) return noteRow(entry.note, marked(around(entry.note.text, words), words));
  if (entry.video) return videoItem(entry.video, marked(entry.name, words));
  if(entry.plot)return renderDevelopment(entry.plot);
  if (entry.making) return makingRow(entry.making, marked(entry.name, words));
  if (entry.plan) return planRow(entry.plan);
  const inside = words.filter(word => !plain(nameOf(entry)).includes(word)); // the words that are only in the text itself
  const row = textRow(entry.name, entry.text, {
    before: entry.channel && face(entry.channel),
    short: marked(around(entry.text, inside), inside),
    full: [...marked(entry.text, inside), button("เปิด", entry.open, "open-place")],
  });
  row.style.cssText = colourOf(entry.channel);
  return row;
}
