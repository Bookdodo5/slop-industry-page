// The videos being made: one line each, and the whole path of one on the paper.
import { button, el, icon, thaiDay } from "./helpers.js";
import { STEP_NAMES, colourOf, live } from "./data.js";
import { face, heading } from "./notes.js";
import { openSheet } from "./sheet.js";

const isDone = video => video.step === "Approved";
const allVideos = () => live.batches.flatMap(batch => batch.videos.map(video => ({ ...video, line: batch.line, order: batch.order })));
const bangkok = time => new Date(time + 7 * 3600000).toISOString();

function whereItStands(video) {
  const step = STEP_NAMES[video.place];
  if (video.step === "Fixing") return "กำลังแก้";
  if (video.step === "Stuck") return "ติดอยู่ที่" + step;
  return video.total ? `${step} ${video.count}/${video.total}` : step;
}
const path = video => el("span", { className: "path", "aria-hidden": "true" }, STEP_NAMES.map((_, index) => el("i", { className: index < video.place ? "past" : index === video.place ? "now" : "" })));

export const makingRow = (video, words) => el("button", { type: "button", className: `making-row ${video.step.toLowerCase()}`, style: colourOf(video.channel), "data-key": "making/" + video.id, onclick: () => openMaking(video.id) },
  face(video.channel), el("span", {}, el("strong", {}, words ?? video.title), path(video)), el("small", {}, whereItStands(video)));

export function makingGroup() {
  const videos = allVideos();
  const making = videos.filter(video => !isDone(video));
  const done = videos.filter(isDone);
  return live.loaded && el("section", {}, heading("กำลังทำ", making.length),
    el("div", { className: "paper" }, making.map(video => makingRow(video)),
      done.length > 0 && button([`งานที่ผ่านแล้ว ${done.length}`, icon("more")], () => openSheet("making/done", doneSheet), "line-button")));
}

export const openMaking = id => openSheet("making/" + id, () => {
  const video = allVideos().find(one => one.id === id);
  const at = bangkok(video.changed);
  return [
    el("div", { className: "sheet-tape", style: colourOf(video.channel) }, face(video.channel), el("span", {}, video.channel?.n)),
    el("h2", { className: "hand" }, video.title),
    el("ol", { className: "steps" }, STEP_NAMES.map((step, index) => el("li", { className: index < video.place || isDone(video) ? "past" : index === video.place ? "now" : "" }, index === video.place ? whereItStands(video) : step))),
    [video.note, video.line].filter(Boolean).map(words => el("p", {}, words)),
    el("p", { className: "soft" }, `อัปเดต ${thaiDay(at)} ${at.slice(11, 16)}`),
  ];
});

const doneSheet = () => [
  el("h2", { className: "hand" }, "งานที่ผ่านแล้ว"),
  live.batches.filter(batch => batch.videos.some(isDone)).map(batch => el("section", { className: "done-batch", style: colourOf(batch.channel) }, face(batch.channel),
    el("div", {}, el("small", {}, batch.order), batch.videos.filter(isDone).map(video => el("p", {}, video.title))))),
];
export const makingVideos = allVideos;
