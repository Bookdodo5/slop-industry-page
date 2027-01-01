// The videos being made: one line each, and the whole path of one on the paper.
import { button, el, icon, thaiDay } from "./helpers.js";
import { STEP_NAMES, colourOf, live, submitReview } from "./data.js";
import { face, heading } from "./notes.js";
import { openSheet } from "./sheet.js";
import { has, urlOf } from "./store.js";
import { canReview, previewOf, readyReviews } from "./preview.js";

const isDone = video => video.step === "Approved";
const allVideos = () => live.batches.flatMap(batch => batch.videos.map(video => ({ ...video, line: batch.line, order: batch.order })));
const bangkok = time => new Date(time + 7 * 3600000).toISOString();

function whereItStands(video) {
  const step = STEP_NAMES[video.place];
  if (video.step === "Fixing") return "กำลังแก้";
  if (video.step === "Stuck") return "ติดอยู่ที่" + step;
  return video.total ? `${step} ${video.count}/${video.total}` : step;
}
const worker = video => video.agent ? `Agent: ${video.agent}` : video.recordedBy ? `Update by: ${video.recordedBy}` : "Agent not assigned";
const path = video => el("span", { className: "path", "aria-hidden": "true" }, STEP_NAMES.map((_, index) => el("i", { className: index < video.place ? "past" : index === video.place ? "now" : "" })));

export const makingRow = (video, words) => el("button", { type: "button", className: `making-row ${video.step.toLowerCase()}`, style: colourOf(video.channel), "data-key": "making/" + video.id, onclick: () => openMaking(video.id) },
  face(video.channel), el("span", {}, el("strong", {}, words ?? video.title), path(video), el("small", { className: "making-worker" }, worker(video))), el("small", {}, whereItStands(video)));

export function makingGroup() {
  const videos = allVideos();
  const making = videos.filter(video => !isDone(video));
  const done = videos.filter(isDone);
  const ready = readyReviews(videos);
  return live.loaded && el("section", {}, heading("กำลังทำ", making.length),
    el("div", { className: "paper" },
      button([el("span", {}, "Ready to review"), el("small", {}, String(ready.length)), icon("more")], () => openSheet("making/ready", readySheet), "line-button review-link"),
      making.map(video => makingRow(video)),
      done.length > 0 && button([`งานที่ผ่านแล้ว ${done.length}`, icon("more")], () => openSheet("making/done", doneSheet), "line-button")));
}

export const openMaking = id => openSheet("making/" + id, () => {
  const video = allVideos().find(one => one.id === id);
  if (!video) return null;
  const at = bangkok(video.changed);
  return [
    el("div", { className: "sheet-tape", style: colourOf(video.channel) }, face(video.channel), el("span", {}, video.channel?.n)),
    el("h2", { className: "hand" }, video.title),
    el("ol", { className: "steps" }, STEP_NAMES.map((step, index) => el("li", { className: index < video.place || isDone(video) ? "past" : index === video.place ? "now" : "" }, index === video.place ? whereItStands(video) : step))),
    el("p", { className: "soft" }, worker(video)),
    video.step === "Ready" && reviewPanel(video),
    [video.note, video.line].filter(Boolean).map(words => el("p", {}, words)),
    el("p", { className: "soft" }, `อัปเดต ${thaiDay(at)} ${at.slice(11, 16)}`),
  ];
});

function reviewControls(video, target) {
  if (!canReview(video) || (target?.type === "media" && !has(target.path))) return el("p", { className: "soft review-missing" }, "Approval needs a verified preview and explicit version.");
  const note = el("textarea", { className: "review-note", rows: 2, placeholder: "What should change? (required for changes)", "aria-label": "Review feedback" });
  const status = el("p", { className: "review-result soft", role: "status" });
  const approve = button(`Approve ${video.version}`, () => decide("Approved"), "review-action review-approve");
  const changes = button("Request changes", () => decide("Fixing"), "review-action review-changes");
  const fallback = el("textarea", { className: "review-note review-copy", rows: 3, readOnly: true, "aria-label": "Copy review feedback to Dot", hidden: true });
  async function decide(decision) {
    const feedback = note.value.trim();
    if (decision === "Fixing" && !feedback) { status.textContent = "Please write what needs changing."; note.focus(); return; }
    // The versioned action, not watching the preview, is the explicit owner decision.
    note.blur();
    approve.disabled = changes.disabled = true;
    status.textContent = "Saving signed owner review…";
    fallback.hidden = true;
    try {
      await submitReview(video, decision, feedback);
      status.textContent = decision === "Approved" ? "Approved exact version. Nothing posted." : "Changes requested.";
    } catch (problem) {
      status.textContent = problem.code === "changed review" ? "This review changed. Reopen the latest Ready clip." : "Review not saved. Owner GitHub write access is required; copy your feedback to Dot instead.";
      fallback.value = `${video.title} (${video.batch} video ${video.number}, version ${video.version}): ${decision === "Approved" ? "I approve this exact preview; do not post." : "Please fix: " + feedback}\nPreview: ${video.preview}`;
      fallback.hidden = false;
    } finally { approve.disabled = changes.disabled = false; }
  }
  return el("div", { className: "review-controls" }, el("p", { className: "soft review-version" }, `Review version: ${video.version}`), note,
    el("div", { className: "review-actions" }, approve, changes), status, fallback);
}

const reviewLabel = "Ready for review, not approved/posted";
function reviewPanel(video) {
  const target = previewOf(video.preview);
  let action;
  if (target?.type === "library") {
    action = el("a", { className: "review-action", href: target.url, target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" }, "Open private preview");
  } else if (target?.type === "media" && has(target.path)) {
    const box = el("div", { className: "review-player" });
    const play = button("Watch private preview", async () => {
      play.disabled = true;
      play.textContent = "Loading preview…";
      try {
        const src = await urlOf(target.path);
        // A live update may have closed this sheet or invalidated the selected Ready version during loading.
        if (!box.isConnected || !readyReviews(allVideos()).some(one => one.id === video.id && one.preview === video.preview)) return;
        box.replaceChildren(el("video", { controls: true, playsInline: true, src, preload: "metadata" }));
      } catch {
        if (box.isConnected) box.replaceChildren(el("p", { className: "soft" }, "Preview could not load. Close and reopen to retry."));
      }
    }, "review-action");
    box.append(play);
    action = box;
  } else action = el("p", { className: "review-missing soft" }, target ? "Private preview file not found." : "No verified preview attached yet.");
  return el("div", { className: "review-panel" }, el("p", { className: "review-badge" }, reviewLabel), action, reviewControls(video, target));
}

const readySheet = () => {
  const ready = readyReviews(allVideos());
  return [el("h2", { className: "hand" }, "Ready to review"),
    el("p", { className: "soft review-caption" }, "Ready means QC completed. Watching does not approve or post a video."),
    ready.length ? ready.map(video => el("article", { className: "review-row" },
      el("header", { className: "review-title" }, face(video.channel), el("div", {}, el("small", { className: "soft" }, video.channel?.n ?? ""), el("h3", {}, video.title), el("small", { className: "soft" }, worker(video)))),
      reviewPanel(video))) : el("p", { className: "review-empty soft" }, "No videos are currently Ready for review.")];
};

const doneSheet = () => [
  el("h2", { className: "hand" }, "งานที่ผ่านแล้ว"),
  live.batches.filter(batch => batch.videos.some(isDone)).map(batch => el("section", { className: "done-batch", style: colourOf(batch.channel) }, face(batch.channel),
    el("div", {}, el("small", {}, batch.order), batch.videos.filter(isDone).map(video => el("p", {}, video.title))))),
];
export const makingVideos = allVideos;
