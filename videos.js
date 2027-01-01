// Finished videos: lines or pictures in the list, and one video with all its upload texts on the paper.
import { button, el, icon, minutes, picture, saveButton, textRow, thaiDay } from "./helpers.js";
import { bangkokTime, colourOf, library, live, lookOf, markPosted, postLink, postedAt } from "./data.js";
import { has, urlOf } from "./store.js";
import { face } from "./notes.js";
import { openSheet } from "./sheet.js";

export const VIDEO_FILTERS = { all: () => true, waiting: video => video.status !== "posted", posted: video => video.status === "posted" };
export const FILTER_NAMES = { all: "ทั้งหมด", waiting: "ยังลงไม่ครบ", posted: "ลงแล้วจริง" };
const VIEW = "board-pictures";
export const shownVideos = { filter: "all", asPictures: matchMedia("(min-width: 1000px)").matches };
try { shownVideos.asPictures = JSON.parse(localStorage.getItem(VIEW)) ?? shownVideos.asPictures; } catch { /* nothing kept */ }
export function showAsPictures(asPictures) {
  shownVideos.asPictures = asPictures;
  try { localStorage.setItem(VIEW, asPictures); } catch { /* private windows can't keep it */ }
}

export const STATUS = { "not posted": "ยังไม่ยืนยันโพสต์", "partly posted": "ลงบางแพลตฟอร์ม", posted: "ลงแล้วจริง" };
const statusOf = video => {
  if (video.status !== "not posted") return STATUS[video.status];
  if (!video.approved) return "รอคุณดู";
  const plan = live.plan.get(video.channel?.s)?.dates.find(post => post.video === video.id);
  return plan ? (bangkokTime(plan.at) < Date.now() ? "เสร็จ · เลยเวลา ยังไม่ยืนยัน" : "เสร็จ · มีแผน") : "เสร็จ · ยังไม่โพสต์";
};
export const videosOf = channel => library.videos.filter(video => !channel || video.channel === channel);
const still = video => picture([`media/p/${video.id}.jpg`, `media/c/${video.id}.jpg`], "", "still");

/* ---------- the list ---------- */
export function videosView(channel) {
  const groups = (channel ? [channel] : library.channels).map(one => videoGroup(one, !channel)).filter(Boolean);
  return groups.length ? groups : el("p", { className: "empty" }, "ยังไม่มีคลิป");
}

// Each channel stands on its own material, under the lettering of its banner.
function videoGroup(channel, hasName) {
  const videos = videosOf(channel).filter(VIDEO_FILTERS[shownVideos.filter]);
  if (!videos.length) return null;
  return el("section", { className: "video-group", ...lookOf(channel) },
    hasName && el("a", { className: "strip", href: "#videos-" + channel.s }, picture([`media/img/${channel.s}-strip.jpg`, `media/s/${channel.s}-banner.jpg`]),
      el("h2", { className: "tape" }, face(channel), el("span", {}, channel.n), el("small", {}, String(videos.length)))),
    el("div", { className: shownVideos.asPictures ? "video-pictures" : "card video-rows" }, videos.map(videoWithHighlights)));
}

const videoWithHighlights = video => video.highlights.length
  ? el("div", { className: "has-highlights" }, videoItem(video), el("div", { className: "highlights", role: "group", "aria-label": "ไฮไลต์ของ " + video.name }, video.highlights.map(highlightItem)))
  : videoItem(video);

const highlightItem = (video, index) => el("button", { type: "button", className: "highlight " + video.status.replace(" ", "-"), title: video.name, "aria-label": video.name, "data-key": "video/" + video.id, onclick: () => openVideo(video) },
  el("span", { className: "photo" }, still(video)), el("span", { className: "status" }, `ไฮไลต์ ${index + 1}`));

export const videoItem = (video, words) => el("button", {
  type: "button", className: `video ${video.wide ? "wide" : ""} ${video.status.replace(" ", "-")}`, style: colourOf(video.channel), "data-key": "video/" + video.id, onclick: () => openVideo(video),
},
  el("span", { className: "photo" }, still(video)),
  el("span", { className: "video-words" }, el("strong", {}, words ?? video.name), el("small", {}, el("span", {}, minutes(video.sec)), el("span", { className: "status" }, statusOf(video)))));

/* ---------- one video on its own paper ---------- */
export const openVideo = video => openSheet("video/" + video.id, () => videoSheet(video));

const videoSheet = video => [
  el("div", { className: "video-top" + (video.wide ? " wide" : ""), style: colourOf(video.channel) },
    player(video),
    el("div", {},
      el("a", { className: "whose", href: "#kit-" + video.channel.s }, face(video.channel), el("span", {}, video.channel.n)),
      video.parent && el("button", { type: "button", className: "from-main", onclick: () => openVideo(video.parent) }, "ไฮไลต์ของ " + video.parent.name),
      el("h2", {}, video.name),
      el("p", {}, `${minutes(video.sec)} ${statusOf(video)}`),
      el("div", { className: "saves" }, saveButton(has(fullFile(video)) ? "คลิป" : "คลิป (ไฟล์เล็ก)", videoFiles(video), video.id + ".mp4"), saveButton("ปก", [`media/c/${video.id}.jpg`], video.id + "-cover.jpg")))),
  video.highlights.length > 0 && el("section", { className: "upload" }, el("h3", {}, "ไฮไลต์", el("small", {}, String(video.highlights.length))), video.highlights.map(one => videoItem(one))),
  video.uploads.map((upload, index) => uploadTexts(upload, video, index)),
];

const fullFile = video => `media/full/${video.id}.mp4`;
const videoFiles = video => [fullFile(video), `media/v/${video.id}.mp4`];

function player(video) {
  const cover = still(video);
  const box = el("div", { className: "photo" }, cover);
  const path = videoFiles(video).reverse().find(has); // the small copy plays, the full one is for saving
  if (!path) return box;
  const play = button(icon("play"), async () => {
    play.classList.add("is-loading");
    try {
      const screen = el("video", { controls: true, playsInline: true, src: await urlOf(path) });
      box.replaceChildren(screen);
      screen.play().catch(() => {});
    } catch {
      box.replaceChildren(cover, el("p", { className: "missing" }, "โหลดคลิปไม่ได้ ลองใหม่"));
    }
  }, "play");
  play.setAttribute("aria-label", "เล่น " + video.name);
  box.append(play);
  return box;
}

/* ---------- the texts for one place it is posted: YouTube, Instagram or Facebook ---------- */
export const uploadId = (video, index, field) => `video-${video.id}-${index}-${field}`;

// As [name here, name in English for the search, the text].
export function uploadFields(upload) {
  const note = [upload.note, upload.shortsNote, upload.fileNote].filter(Boolean).join("\n");
  return [
    upload.title ? ["ชื่อคลิป", "title", upload.title] : [upload.captionEvidence === "excerpt" ? "แคปชั่นที่ตรวจเห็น (บางส่วน)" : "แคปชั่น", "caption", upload.desc],
    upload.title && [upload.captionEvidence === "excerpt" ? "คำอธิบายที่ตรวจเห็น (บางส่วน)" : "คำอธิบาย", "description", upload.desc],
    ["คอมเมนต์ปักหมุด", "pinned comment", upload.pin],
    ...(upload.tests ?? []).map((title, number) => [`ชื่อสำรอง ${number + 1}`, `title to test ${number + 1}`, title]),
    ["ชื่อไฟล์", "film file", upload.fileName],
    ["เฟรมปก", "cover frame", upload.at],
    ["โน้ต", "note", note],
  ].filter(field => field && field[2]);
}

export function postedWords(upload, video) {
  const posted = postedAt(upload, video);
  if (upload.wait) return "รอคุณดู";
  return posted ? "ยืนยันลงแล้ว " + posted.replace(/^\d{4}-\d\d-\d\d/, day => thaiDay(day)) : "กดยืนยันเมื่อโพสต์จริง";
}
export const placeName = upload => upload.where.split(", once")[0].replace(" and ", ", ");

// Pressed when it is posted, pressed again to take that back. The upload text itself is not changed here.
function postedMark(upload, video) {
  if (upload.wait) return el("small", {}, postedWords(upload, video));
  const say = () => {
    mark.setAttribute("aria-pressed", String(Boolean(postedAt(upload, video))));
    mark.replaceChildren(postedWords(upload, video));
  };
  const mark = button("", async () => { if (await markPosted(upload, !postedAt(upload, video))) say(); }, "posted-mark");
  say();
  return mark;
}

const uploadTexts = (upload, video, index) => el("section", { className: "upload" },
  el("h3", {}, el("span", {}, placeName(upload)), postedMark(upload, video),
    postedAt(upload, video) && postLink(upload, video).startsWith("https://") && el("a", { href: postLink(upload, video), target: "_blank", rel: "noopener noreferrer" }, "เปิดดู")),
  index > 0 && upload.name !== video.name && el("p", { className: "upload-name" }, upload.name),
  uploadFields(upload).map(([name, english, text]) => textRow(name, text, { id: uploadId(video, index, english.replaceAll(" ", "-")), copy: !["cover frame", "note"].includes(english) })));
