// Channels: a wall of thirteen banners, and one channel's kit with a line for every text.
import { copyButton, el, picture, saveButton, textRow } from "./helpers.js";
import { colourOf, library, live, lookOf } from "./data.js";
import { face, noteCount } from "./notes.js";
import { videosOf } from "./videos.js";
import { openPlan, rhythmWords } from "./plan.js";
import { workshopView } from "./workshop.js";
import { guideContent } from "./guides.js";

const verifiedProfiles = channel => Object.entries(channel.liveProfiles ?? {}).filter(([, p]) => p.status === "verified");
export const isSocial = channel => channel.liveProfiles?.YouTube?.status !== "verified";
const primaryHandle = channel => {
  const profile = channel.liveProfiles?.YouTube?.status === "verified" ? channel.liveProfiles.YouTube : verifiedProfiles(channel)[0]?.[1];
  return profile?.handle ? "@" + profile.handle.replace(/^@/, "") : "";
};
export const kitId = (channel, english) => `${channel.s}-${english.toLowerCase().replaceAll(" ", "-")}`;
const bannerOf = channel => picture([`media/s/${channel.s}-banner.jpg`, `media/img/${channel.s}-banner.jpg`], "", "banner");

/* ---------- all channels ---------- */
export const channelsView = () => el("div", { className: "channel-cards" }, library.channels.map(channel => {
  const [videos, ideas] = [videosOf(channel).length, noteCount("", channel)];
  return el("a", { className: "channel-card", href: "#kit-" + channel.s, style: colourOf(channel) },
    bannerOf(channel), face(channel), el("strong", {}, channel.n),
    el("small", {}, videos > 0 && el("span", {}, videos + " คลิป"), ideas > 0 && el("span", {}, ideas + " ไอเดีย"), !videos && !ideas && "ยังว่าง"));
}));

/* ---------- the texts of a kit, as [name here, name in English for the search, the text] ---------- */
const present = texts => texts.filter(([, , text]) => text);

// Copied at every upload.
const uploadTexts = channel => present([
  [isSocial(channel) ? "แคปชั่นทุกโพสต์" : "คำอธิบายใต้ทุกคลิป", "description for every video caption", channel.x.d],
  ["คอมเมนต์แรก", "first comment", channel.x.c],
  ["คีย์เวิร์ด", "keywords", channel.k],
  ["น้ำเสียงเวลาโพสต์", "posting voice", channel.x.voice],
]);
// Only verified platform profiles are the source for current descriptions.
const pageTexts = channel => verifiedProfiles(channel).map(([platform, profile]) =>
  [platform + " · คำอธิบายจริง", "live " + platform + " description", profile.description || "(ไม่มีคำอธิบาย)"]);
const nameTexts = channel => present([["ชื่อแบรนด์ (เป้าหมาย)", "brand name", channel.n], ["ชื่ออังกฤษของแบรนด์ (เป้าหมาย)", "English brand name", channel.en]]);
const playlistTexts = channel => channel.x.pl.flatMap(([name, text], index) => {
  const list = isSocial(channel) ? "ไฮไลต์" : "เพลย์ลิสต์";
  return [[`${list} ${index + 1}`, `playlist highlight ${index + 1} name`, name], [`คำอธิบาย${list} ${index + 1}`, `playlist highlight ${index + 1} description`, text]];
});
const settings = channel => isSocial(channel) ? [["หมวด", channel.cat]] : [
  ["การมองเห็น", "ส่วนตัว"], ["หมวด", channel.cat], ["ภาษา", "ไทย"], ["แท็ก", "ใช้คีย์เวิร์ดของช่อง"], ["คอมเมนต์", "เปิด แต่พักอันที่ไม่เหมาะสมไว้ตรวจ"], ["สำหรับเด็ก", "ไม่ใช่"],
];
export const kitTexts = channel => [...nameTexts(channel), ...uploadTexts(channel), ...pageTexts(channel), ...playlistTexts(channel), ...present([["โน้ต", "good to know note", channel.note]])];

/* ---------- one channel ---------- */
const row = channel => ([name, english, text]) => textRow(name, text, { id: kitId(channel, english) });
// A line that opens to more lines.
const groupRow = (name, short, rows) => textRow(name, short, { copy: false, full: rows });

// Goes to the kit with one of its texts open.
let textToOpen = "";
export function showKitText(channel, english) {
  textToOpen = kitId(channel, english);
  location.hash = "kit-" + channel.s;
}
function openText(kit) {
  const line = textToOpen && kit.querySelector("#" + CSS.escape(textToOpen));
  textToOpen = "";
  if (!line) return;
  line.firstChild.click();
  requestAnimationFrame(() => line.scrollIntoView({ block: "center" }));
}

const level = (className, name, ...content) => el("section", { className: "level " + className }, el("h2", {}, name), content);

// Observed platform data is not the editable launch kit. Keep the checked date and actual links visible.
const actualProfileRows = channel => Object.entries(channel.liveProfiles ?? {}).map(([platform, profile]) => {
  if (profile.status !== "verified") return textRow(platform, profile.description || "ยังไม่ได้ตรวจ", { copy: false });
  const videos = profile.videos ?? [];
  const name = profile.name || "@" + profile.handle;
  const summary = name + " · " + videos.length + " คลิปที่พบ\n" + (profile.description || "(ไม่มีคำอธิบาย)");
  const detail = [
    el("a", { href: profile.url, target: "_blank", rel: "noopener noreferrer" }, "เปิดหน้าช่องจริง ↗"),
    textRow("ชื่อจริง", name), profile.handle && textRow("แฮนเดิลจริง", "@" + profile.handle.replace(/^@/, "")),
    textRow("คำอธิบายจริง", profile.description || "(ไม่มีคำอธิบาย)"),
    el("p", {}, "คลิปที่พบ: " + videos.length),
    profile.inventoryNote && el("p", {}, profile.inventoryNote),
    ...videos.map(video => el("a", { className: "line-button", href: video.url, target: "_blank", rel: "noopener noreferrer" }, video.title + " ↗"))
  ];
  return textRow(platform + " · ตรวจแล้ว", summary, {id: kitId(channel, "live " + platform + " description"), copy: false, full: detail});
});

// The same places on every channel: what each upload needs, what sets up the page, pictures, notes, and below them how the channel is made. Each channel's look comes from [data-look].
export function kitView(channel) {
  const handle = primaryHandle(channel);
  const lists = playlistTexts(channel).map(row(channel));
  const workshop = workshopView(channel);
  const kit = el("article", { className: "kit", ...lookOf(channel) },
    el("header", { style: `background:${channel.p.bg};color:${channel.p.ink}` }, bannerOf(channel), el("div", { className: "who" }, face(channel),
      el("div", {}, el("h1", {}, channel.n), el("p", {}, handle)), handle && copyButton(handle, "แฮนเดิลจริง")),
      el("nav", { className: "kit-links" },
        el("a", { href: "#videos-" + channel.s }, `${videosOf(channel).length} คลิป`),
        el("a", { href: "#ideas-" + channel.s }, `${noteCount("", channel)} ไอเดีย`),
        el("button", { type: "button", onclick: () => openPlan(channel) }, live.loaded ? rhythmWords(channel) : "แผน"),
        el("button", { type: "button", onclick: () => workshop.scrollIntoView() }, "วิธีทำ")),
      verifiedProfiles(channel).length > 0 && el("nav", { className: "kit-links accounts" }, verifiedProfiles(channel).filter(([, p]) => p.url?.startsWith("https://")).map(([platform, p]) => el("a", { href: p.url, target: "_blank", rel: "noopener noreferrer" }, platform)))),
    level("each-upload", "แม่แบบสำหรับโพสต์ (ไม่ใช่ข้อความที่ลงจริง)", el("div", { className: "card" }, uploadTexts(channel).map(row(channel)))),
    level("page-setup", "หน้าช่อง (ข้อมูลจริง)", 
      channel.liveCheckedAt ? el("p", {}, "ตรวจล่าสุด " + new Date(channel.liveCheckedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })) : el("p", {}, "ยังไม่ได้ตรวจข้อมูลบนช่องจริง"),
      el("div", { className: "tiles" }, actualProfileRows(channel)),
      el("h3", {}, "เป้าหมายและข้อเสนอ (ไม่ใช่ข้อมูลจริงบนแพลตฟอร์ม)"),
      el("div", { className: "tiles" }, nameTexts(channel).map(row(channel)),
      groupRow(isSocial(channel) ? "ข้อเสนอไฮไลต์" : "ข้อเสนอเพลย์ลิสต์", channel.x.pl.map(([name]) => name).join(", "), lists))),
    level("files", "รูป", el("div", { className: "files-row" }, kitPictures(channel))),
    level("extras", "โน้ต", el("div", { className: "card" },
      channel.note && textRow("ข้อสังเกต/ข้อเสนอเกี่ยวกับชื่อ (ยังไม่ยืนยัน)", channel.note, { id: kitId(channel, "good to know note"), copy: false }),
      groupRow("เป้าหมายการตั้งค่าอัปโหลด (ยังไม่ได้ตรวจ)", settings(channel).map(([, value]) => value).join(", "), [el("dl", {}, settings(channel).map(([name, value]) => [el("dt", {}, name), el("dd", {}, value)]))]),
      isSocial(channel) && groupRow("กฎของแต่ละแอป", "Instagram, Facebook, TikTok", [el("div", { className: "guide" }, guideContent("platform-rules"))]),
      groupRow("สถิติ", "ยังไม่มีตัวเลข", ["ยังไม่มีตัวเลข"]))));
  openText(kit);
  return [kit, workshop];
}

function kitPictures(channel) {
  const files = [["โปรไฟล์", "profile.jpg"], [isSocial(channel) ? "ปก" : "แบนเนอร์", "banner.jpg"],
    ...isSocial(channel) ? channel.x.pl.map(([name], index) => [name, `highlight-${index + 1}.jpg`]) : [["ลายน้ำ", "watermark.png"]]];
  return files.map(([name, file]) => el("div", { className: "file " + file.split(".")[0] }, picture([`media/img/${channel.s}-${file}`], name), saveButton(name, [`media/img/${channel.s}-${file}`], `${channel.s}-${file}`)));
}
