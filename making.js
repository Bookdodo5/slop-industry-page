// The videos being made: one line each, and the whole path of one on the paper.
import { button, el, icon, thaiDay } from "./helpers.js";
import { STEP_NAMES, colourOf, live, submitReview, submitPlotReview, saveWorkReviewPolicy } from "./data.js";
import { face, heading, openNote } from "./notes.js";
import {plotDevelopmentRows,plotDevelopmentCard,plotDevelopmentSheet,policyControl} from "./plot-progress.mjs";
import { openSheet } from "./sheet.js";
import { has, urlOf } from "./store.js";
import { canReview, previewOf, readyReviews } from "./preview.js";

const isDone = video => video.step === "Approved";
const allVideos = () => live.batches.flatMap(batch => batch.videos.map(video => ({ ...video, line: batch.line, order: batch.order })));
const bangkok = time => new Date(time + 7 * 3600000).toISOString();

function whereItStands(video) {
  const step = STEP_NAMES[video.place];
  if (video.qcBlocked) return video.qcState === "pending" ? "QC audit pending" : "QC audit failed";
  if (video.step === "Fixing") return "กำลังแก้";
  if (video.step === "Stuck") return "ติดอยู่ที่" + step;
  return video.total ? `${step} ${video.count}/${video.total}` : step;
}
const worker = video => video.agent ? `Agent: ${video.agent}` : video.recordedBy ? `Update by: ${video.recordedBy}` : "Agent not assigned";
const path = video => el("span", { className: "path", "aria-hidden": "true" }, STEP_NAMES.map((_, index) => el("i", { className: index < video.place ? "past" : index === video.place ? "now" : "" })));

export const makingRow = (video, words) => el("button", { type: "button", className: `making-row ${video.step.toLowerCase()}`, style: colourOf(video.channel), "data-key": "making/" + video.id, onclick: () => openMaking(video.id) },
  face(video.channel), el("span", {}, el("strong", {}, words ?? video.title), path(video), el("small", { className: "making-worker" }, worker(video)+(video.reviewPolicy==="final-only"?" · ดูแค่ตอนจบ":""))), el("small", {}, whereItStands(video)));

export const developmentRows=()=>plotDevelopmentRows(live.notes.map(note=>({...note.saved,id:note.id})));
const plotChannel=id=>live.notes.find(note=>note.id===id)?.channel;
export const renderDevelopment=card=>plotDevelopmentCard(card,{el,face,colourOf,openPlot,channel:plotChannel(card.id),stepNames:STEP_NAMES});
const openPlot=id=>openSheet("making/plot-"+id,()=>{const card=developmentRows().find(one=>one.id===id);return card?plotDevelopmentSheet(card,{el,icon,button,face,colourOf,openNote,channel:plotChannel(id),stepNames:STEP_NAMES,submitPlotReview,savePolicy:saveWorkReviewPolicy,onSaved:()=>openPlot(id)}):null;});
const episodePolicyControl=video=>video.policyTarget&&policyControl({el,button,target:video.policyTarget,mode:video.reviewPolicy??"standard",savePolicy:saveWorkReviewPolicy,onSaved:()=>openMaking(video.id)});
export function makingGroup(){
 const plots=developmentRows(),videos=allVideos(),making=videos.filter(v=>!isDone(v)),done=videos.filter(isDone);
 const ready=readyReviews(videos).filter(v=>canReview(v)),pending=plots.filter(p=>p.state==="awaiting-review");
 const needs=pending.length+ready.length,active=making.filter(v=>!ready.some(r=>r.id===v.id)),other=plots.filter(p=>p.state!=="awaiting-review");
 return live.loaded&&el("section",{},needs>0&&heading("Needs You · รอคุณ",needs),
 needs>0&&el("div",{className:"paper"},button([el("span", {}, "Ready to review"),el("small",{},String(ready.length)),icon("more")],openReadyList,"line-button review-link"),pending.map(renderDevelopment),ready.map(v=>makingRow(v))),
 heading("กำลังทำ",active.length+other.length),el("div",{className:"paper"},other.map(renderDevelopment),active.map(v=>makingRow(v)),
 done.length>0&&button([`งานที่ผ่านแล้ว ${done.length}`,icon("more")],()=>openSheet("making/done",doneSheet),"line-button")));
}

export function openMaking(id) {
  const current = allVideos().find(one => one.id === id);
  if (current?.step === "Ready") return openReady(id);
  return openSheet("making/" + id, () => {
  const video = allVideos().find(one => one.id === id);
  if (!video) return null;
  const at = bangkok(video.changed);
  return [
    el("div", { className: "sheet-tape", style: colourOf(video.channel) }, face(video.channel), el("span", {}, video.channel?.n)),
    el("h2", { className: "hand" }, video.title),
    el("ol", { className: "steps" }, STEP_NAMES.map((step, index) => el("li", { className: index < video.place || isDone(video) ? "past" : index === video.place ? "now" : "" }, index === video.place ? whereItStands(video) : step))),
    el("p", { className: "soft" }, worker(video)),
    episodePolicyControl(video),
    video.qcBlocked && el("div", { className: "review-panel" }, el("p", { className: "review-badge" }, whereItStands(video)), el("p", { className: "soft" }, video.qcReason + ". Preview and approval withheld until exact-version reuse QC passes.")),
    video.step === "Ready" && button("Review this clip", () => openReady(video.id), "review-action"),
    [video.note, video.line].filter(Boolean).map(words => el("p", {}, words)),
    el("p", { className: "soft" }, `อัปเดต ${thaiDay(at)} ${at.slice(11, 16)}`),
  ];
  });
}

// Only a short version label is rendered. The exact full hash remains on the video record for signed review.
const shortVersion = version => /^[a-f0-9]{12,}$/i.test(String(version)) ? String(version).slice(0, 7) : String(version).slice(0, 24);
const canOpenPreview = video => { const target = previewOf(video.preview); return target?.type === "library" || (target?.type === "media" && has(target.path)); };
let readyChannel = "";
const openReadyList = () => openSheet("making/ready", readySheet);
const openReady = id => openSheet("making/ready-clip-" + id, () => readyClip(id));

function reviewControls(video, target) {
  if (!canReview(video) || !canOpenPreview(video)) return null;
  const note = el("textarea", { className: "review-note", rows: 3, placeholder: "What should change?", "aria-label": "Review feedback" });
  const status = el("p", { className: "review-result soft", role: "status", hidden: true });
  const fallback = el("textarea", { className: "review-note review-copy", rows: 3, readOnly: true, "aria-label": "Copy review feedback to Dot", hidden: true });
  const approve = button("Approve", () => decide("Approved"), "review-action review-approve");
  approve.setAttribute("aria-label", "Approve this exact preview version (not posting)");
  const changes = button("Request changes", () => toggleForm(!form.hidden ? false : true), "review-action review-changes");
  changes.setAttribute("aria-expanded", "false");
  changes.setAttribute("aria-controls", "review-feedback-form");
  const send = button("Send changes", () => decide("Fixing"), "review-action review-approve");
  const cancel = button("Cancel", () => toggleForm(false), "review-action review-cancel");
  const form = el("div", { className: "review-feedback-form", id: "review-feedback-form", hidden: true }, note,
    el("div", { className: "review-actions" }, send, cancel));
  function toggleForm(show) {
    form.hidden = !show;
    changes.setAttribute("aria-expanded", String(show));
    if (show) note.focus(); else changes.focus();
  }
  const message = text => { status.hidden = false; status.textContent = text; };
  async function decide(decision) {
    const feedback = decision === "Fixing" ? note.value.trim() : "";
    if (decision === "Fixing" && !feedback) { message("Please write what needs changing."); note.focus(); return; }
    note.blur();
    approve.disabled = changes.disabled = send.disabled = cancel.disabled = true;
    message("Saving signed owner review…");
    fallback.hidden = true;
    try {
      await submitReview(video, decision, feedback);
      openReadyList();
    } catch (problem) {
      message(problem.code === "changed review" ? "This review changed. Reopen the latest Ready clip." : "Review not saved. Owner GitHub write access is required. Copy feedback to Dot instead.");
      fallback.value = `${video.title} (${video.batch} video ${video.number}, version ${video.version}): ${decision === "Approved" ? "I approve this exact preview; do not post." : "Please fix: " + feedback}\nPreview: ${video.preview}`;
      fallback.hidden = false;
    } finally { approve.disabled = changes.disabled = send.disabled = cancel.disabled = false; }
  }
  return el("div", { className: "review-controls" },
    el("div", { className: "review-actions review-primary-actions" }, approve, changes), form, status, fallback);
}

function reviewPreviewAction(video) {
  const target = previewOf(video.preview);
  if (target?.type === "library") {
    return el("a", { className: "review-watch", href: target.url, target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" }, icon("play"), "Watch preview");
  }
  if (target?.type === "media" && has(target.path)) {
    const box = el("div", { className: "review-player" });
    const play = button([icon("play"), "Watch preview"], async () => {
      play.disabled = true;
      play.textContent = "Loading preview…";
      try {
        const src = await urlOf(target.path);
        if (!box.isConnected || !readyReviews(allVideos()).some(one => one.id === video.id && one.preview === video.preview && one.version === video.version)) return;
        box.replaceChildren(el("video", { controls: true, playsInline: true, src, preload: "metadata" }));
      } catch {
        if (box.isConnected) box.replaceChildren(el("p", { className: "soft" }, "Preview could not load. Reopen the clip to retry."));
      }
    }, "review-watch");
    box.append(play);
    return box;
  }
  return el("p", { className: "review-missing soft" }, "No verified preview attached yet.");
}

function readyClip(id) {
  const video = readyReviews(allVideos()).find(one => one.id === id);
  if (!video) return readySheet();
  const version = shortVersion(video.version);
  return [el("div", { className: "review-clip" },
    button("‹ Ready list", openReadyList, "review-back"),
    el("header", { className: "review-clip-heading" }, el("p", { className: "review-badge" }, video.audioUnverified ? "Visual QC passed · Audio listening unverified · Not approved or posted" : "QC passed · Not approved or posted"),
      el("h2", { className: "hand" }, video.title),
      el("p", { className: "soft review-clip-meta" }, [video.channel?.n, worker(video), version ? `Rev ${version}` : ""].filter(Boolean).join(" · "))),
    episodePolicyControl(video), reviewPreviewAction(video), reviewControls(video, previewOf(video.preview)),
    video.note && el("details", { className: "review-extra" }, el("summary", {}, "Production details"), el("p", {}, video.note)))];
}

function readySheet() {
  const ready = readyReviews(allVideos());
  const channels = [...new Set(ready.map(video => video.channel?.n ?? "Other"))].sort((a, b) => a.localeCompare(b));
  if (readyChannel && !channels.includes(readyChannel)) readyChannel = "";
  const list = el("div", { className: "review-list" });
  const select = el("select", { className: "review-filter", "aria-label": "Filter Ready clips by channel" },
    el("option", { value: "" }, `All channels (${ready.length})`),
    channels.map(name => el("option", { value: name }, `${name} (${ready.filter(video => (video.channel?.n ?? "Other") === name).length})`)));
  const show = () => {
    const filtered = ready.filter(video => !readyChannel || (video.channel?.n ?? "Other") === readyChannel);
    list.replaceChildren(...(filtered.length ? filtered.map(video => el("button", { type: "button", className: "review-list-row", onclick: () => openReady(video.id) },
      face(video.channel), el("span", { className: "review-list-words" }, el("strong", {}, video.title), el("small", {}, worker(video), !canOpenPreview(video) ? " · No preview" : "")), icon("more"))) : [el("p", { className: "review-empty soft" }, "No videos are currently Ready for review.")]));
  };
  select.value = readyChannel;
  select.addEventListener("change", () => { readyChannel = select.value; show(); });
  show();
  return [el("div", { className: "review-list-head" }, el("h2", { className: "hand" }, "Ready to review"),
    el("p", { className: "soft review-caption" }, `${ready.length} clips · Watch and review; no automatic posting.`), select), list];
}

const doneSheet = () => [
  el("h2", { className: "hand" }, "งานที่ผ่านแล้ว"),
  live.batches.filter(batch => batch.videos.some(isDone)).map(batch => el("section", { className: "done-batch", style: colourOf(batch.channel) }, face(batch.channel),
    el("div", {}, el("small", {}, batch.order), batch.videos.filter(isDone).map(video => el("p", {}, video.title))))),
];
export const makingVideos = allVideos;
