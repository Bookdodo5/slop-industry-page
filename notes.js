// Ideas. In the list each one is a line or two. A tap opens the whole paper, where every part of it can be changed.
import { byId, button, choice, el, finishTyping, icon, iconButton, picture, toast, writingBox } from "./helpers.js";
import { STAGES, addNotes, changeNote, colourOf, dropNote, library, live, lookOf, noteWithId, orderProduction, putBack } from "./data.js";
import { closeSheet, openSheet } from "./sheet.js";
import { makeDraggable } from "./drag.js";

export const face = channel => channel
  ? picture([`media/s/${channel.s}-profile.jpg`, `media/img/${channel.s}-profile.jpg`], channel.n, "face")
  : el("span", { className: "face no-picture", role: "img", "aria-label": "ยังไม่มีช่อง" });
export const heading = (words, count) => el("h2", { className: "group-name" }, words, count > 0 && el("small", {}, String(count)));

/* ---------- the stage: a small mark you can press to change it ---------- */
const MARKS = { finished: "done", uploaded: "up", dropped: "close" };
const stageChoice = (note, className) => choice(
  { className, "aria-label": "สถานะ", onchange: event => moveToStage(note, event.target.value) }, Object.entries(STAGES), note.stage);
const stageMark = note => el("span", { className: "stage " + note.stage.replace(" ", "-"), title: STAGES[note.stage] },
  MARKS[note.stage] && icon(MARKS[note.stage]), stageChoice(note, "over"));

export function moveToStage(note, stage) {
  if (stage === "dropped") return dropNote(note);
  if (note.stage === "dropped" && stage === "raw") return putBack(note);
  return changeNote(note.id, { stage }, "ย้ายไป " + STAGES[stage]);
}

/* ---------- the list ---------- */
export function noteRow(note, words) {
  const row = el("article", { className: "note slot", style: colourOf(note.channel), id: "note-" + note.id, "data-note": note.id, "data-key": "note/" + note.id },
    el("button", { type: "button", className: "note-open", onclick: () => openNote(note.id) }, face(note.channel), el("span", { className: "note-text" }, words ?? note.text)),
    note.pin && icon("pin"), stageMark(note));
  makeDraggable(row, note);
  return row;
}

export const shownStage = { name: "" }; // "" shows every stage but dropped
const inView = (note, channel) => channel === undefined || (note.channel ?? null) === channel;
export const noteCount = (stage, channel) => live.notes.filter(note => inView(note, channel) && (stage ? note.stage === stage : note.stage !== "dropped")).length;

/* ---------- the board: every channel has its own piece of wall with its papers on it ---------- */
const MOST = 6; // papers of one channel before "more", so that several channels fit on a phone
const opened = new Set(); // the pieces whose other papers are shown, like "name" and "name done"
const LAYOUT = "board-board";
export const ideasLayout = { asBoard: true };
try { ideasLayout.asBoard = JSON.parse(localStorage.getItem(LAYOUT)) ?? true; } catch { /* nothing kept */ }
export function showAsBoard(asBoard) {
  ideasLayout.asBoard = asBoard;
  try { localStorage.setItem(LAYOUT, asBoard); } catch { /* private windows can't keep it */ }
}

function boardPiece(channel, isAlone) {
  const isHere = note => (note.channel ?? null) === channel && (shownStage.name ? note.stage === shownStage.name : note.stage !== "dropped");
  const notes = live.notes.filter(isHere);
  if (!notes.length) return null;
  const isDone = note => !shownStage.name && ["finished", "uploaded"].includes(note.stage);
  const open = notes.filter(note => !isDone(note)).sort((a, b) => (b.stage === "in work") - (a.stage === "in work"));
  const done = notes.filter(isDone);
  const key = channel?.s ?? "none";
  const papers = some => el("div", { className: "notes", "data-channel-name": channel?.n ?? "" }, some.map(note => noteRow(note)));
  const more = (words, name) => button(opened.has(name) ? "ย่อ" : words, () => {
    opened.has(name) ? opened.delete(name) : opened.add(name);
    piece.replaceWith(boardPiece(channel, isAlone));
  }, "more");
  const showsDone = isAlone || opened.has(key + " done");
  const piece = el("section", { className: "piece", ...lookOf(channel) },
    !isAlone && el("h2", {}, el("a", { className: "tape", href: "#ideas-" + key }, face(channel), el("span", {}, channel?.n ?? "ยังไม่มีช่อง")), iconButton("add", "เพิ่มไอเดีย " + (channel?.n ?? ""), () => openNewNote(channel))),
    open.length > 0 && papers(isAlone || opened.has(key) ? open : open.slice(0, MOST)),
    showsDone && done.length > 0 && [el("h3", {}, "เสร็จแล้ว"), papers(done)],
    !isAlone && (open.length > MOST || done.length > 0) && el("div", { className: "more-row" },
      open.length > MOST && more(`อีก ${open.length - MOST}`, key), done.length > 0 && more(`เสร็จแล้ว ${done.length}`, key + " done")));
  return piece;
}

const boardView = channel => channel === undefined
  ? [el("div", { className: "board" }, [...library.channels, null].map(one => boardPiece(one, false)))].filter(board => board.children.length)
  : [boardPiece(channel, true)].filter(Boolean);

// channel: one channel, null for ideas without one, or undefined for all of them.
export function ideasView(channel) {
  if (ideasLayout.asBoard) {
    const board = boardView(channel);
    if (board.length) return board;
  }
  const stages = shownStage.name ? [shownStage.name] : ["in work", "raw", "finished", "uploaded"];
  const groups = stages.map(stage => stageGroup(stage, channel)).filter(Boolean);
  if (groups.length) return groups;
  return live.loaded ? button([icon("add"), "เพิ่มไอเดีย"], () => openNewNote(channel ?? null), "empty-add") : el("p", { className: "empty" }, "กำลังโหลด");
}

function stageGroup(stage, channel) {
  const channels = channel === undefined ? [...library.channels, null] : [channel];
  const blocks = channels.map(one => {
    const notes = live.notes.filter(note => note.stage === stage && (note.channel ?? null) === one);
    return notes.length > 0 && el("div", { className: "notes", "data-stage": stage, "data-channel-name": one?.n ?? "" }, notes.map(note => noteRow(note)));
  }).filter(Boolean);
  return blocks.length > 0 && el("section", { className: "idea-group" + (channel ? " one-channel" : "") },
    !shownStage.name && heading(STAGES[stage], noteCount(stage, channel)), el("div", { className: "paper" }, blocks));
}

/* ---------- one idea on its own paper ---------- */
const channelOptions = [["", "ยังไม่มีช่อง"]];
export const setUpChannelOptions = () => channelOptions.splice(1, Infinity, ...library.channels.map(channel => [channel.n, channel.n]));

export const openNote = id => openSheet("note/" + id, () => {
  const note = noteWithId(id);
  return note && noteSheet(note);
});

function productionOrder(note) {
  const previous = note.saved.productionRequest;
  if (previous) return el("div", { className: "review-panel" }, el("p", { className: "review-badge" }, `Production request: ${previous.state ?? "recorded"}`), previous.note && el("p", {}, previous.note));
  if (note.saved.stage !== "picked" || !note.channel) return null;
  const feedback = el("textarea", { className: "review-note", rows: 2, placeholder: "Production directions (optional)", "aria-label": "Production order note" });
  const response = el("p", { role: "status", className: "review-result soft" });
  const copy = el("textarea", { className: "review-note", rows: 3, readOnly: true, hidden: true, "aria-label": "Copy order to Dot" });
  const send = button("Confirm order", async () => {
    feedback.blur();
    send.disabled = true;
    response.textContent = "Saving signed production request…";
    copy.hidden = true;
    try { await orderProduction(note, feedback.value); response.textContent = "Queued. No production or posting has started."; }
    catch (problem) {
      response.textContent = problem.code === "changed order" || problem.code === "moved" ? "Idea or request has changed. Reopen it before ordering." : "Order not saved. Owner GitHub write access is required; copy the request to Dot instead.";
      copy.value = `Please order production for picked idea ${note.id}: ${note.text} (${note.channel?.n}). ${feedback.value.trim()} Do not post.`;
      copy.hidden = false;
    } finally { send.disabled = false; }
  }, "review-action review-approve");
  return el("details", { className: "production-order review-panel" }, el("summary", { className: "review-badge" }, "Order production"),
    el("p", { className: "soft" }, "Queue this selected idea for an agent. The order does not approve a video or authorize publication."), feedback, send, response, copy);
}

const noteSheet = note => [
  el("div", { className: "sheet-tape", style: colourOf(note.channel) }, face(note.channel),
    choice({ "aria-label": "ช่อง", onchange: event => changeNote(note.id, { channel: event.target.value }, "ย้ายช่องแล้ว") }, channelOptions, note.channel?.n ?? "")),
  writingBox("ไอเดีย", note.text, (words, box) => {
    if (words) return changeNote(note.id, { text: words }, "บันทึกแล้ว");
    box.value = note.text; // an idea can't be empty
  }, "hand"),
  el("div", { className: "segments", role: "group", "aria-label": "สถานะ" }, Object.entries(STAGES).map(([stage, label]) =>
    el("button", { type: "button", "aria-pressed": String(note.stage === stage), onclick: () => note.stage !== stage && moveToStage(note, stage) }, label))),
  writingBox("รายละเอียด", note.note, words => changeNote(note.id, { note: words }, "บันทึกแล้ว"), "details"),
  productionOrder(note),
  el("div", { className: "sheet-foot" },
    writingBox("ใครคิด", note.from, words => changeNote(note.id, { from: words }, "บันทึกแล้ว"), "from"),
    button([icon("pin"), note.pin ? "เลิกปักหมุด" : "ปักหมุด"], () => changeNote(note.id, { pin: !note.pin }, note.pin ? "เลิกปักหมุดแล้ว" : "ปักหมุดแล้ว"), "quiet")),
];

/* ---------- a new idea ---------- */
const DRAFT = "board-draft";
const draft = {
  read() { try { return localStorage.getItem(DRAFT) ?? ""; } catch { return ""; } },
  write(text) { try { localStorage.setItem(DRAFT, text); } catch { /* private windows can't keep a draft */ } },
};
const withoutBullet = line => line.replace(/^\s*(?:[-*•–]|\d{1,3}[.)])\s+/, "").trim();

export function openNewNote(startChannel) {
  let channel = startChannel;
  openSheet("new/note", () => newNoteSheet(channel, picked => { channel = picked; }));
  byId("new-note").focus();
}

function newNoteSheet(channel, pick) {
  const box = writingBox("คิดอะไรออก", draft.read(), () => {}, "hand");
  box.id = "new-note";
  const lines = () => box.value.split("\n").map(withoutBullet).filter(Boolean);
  const apart = el("input", { type: "checkbox" });
  const apartWords = el("span");
  const apartLabel = el("label", { className: "apart" }, apart, apartWords);
  const recount = () => {
    apartLabel.hidden = lines().length < 2;
    apartWords.textContent = `แยกเป็น ${lines().length} ไอเดีย`;
    draft.write(box.value);
  };
  const faces = el("div", { className: "face-picks", role: "group", "aria-label": "ช่อง" }, library.channels.map(one => {
    const made = el("button", { type: "button", style: colourOf(one), title: one.n, "aria-label": one.n, "aria-pressed": String(one === channel), onclick: () => {
      channel = channel === one ? null : one;
      pick(channel);
      for (const other of faces.children) other.setAttribute("aria-pressed", String(other.title === channel?.n));
    } }, face(one));
    return made;
  }));
  const submit = button("เพิ่ม", async () => {
    const texts = apart.checked ? lines() : [box.value.trim()].filter(Boolean);
    if (!texts.length) return box.focus();
    submit.disabled = true;
    const unsaved = await addNotes(texts, { channel: channel?.n ?? "" });
    submit.disabled = false;
    box.value = unsaved.join("\n");
    recount();
    if (unsaved.length) return;
    closeSheet();
    const [newest] = live.notes.filter(note => note.text === texts[0]).sort((a, b) => b.created - a.created);
    toast("เพิ่มแล้ว", newest && "เปิดดู", () => openNote(newest.id));
  }, "main-button");
  box.addEventListener("input", recount);
  box.addEventListener("keydown", event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) submit.click(); });
  recount();
  return [box, apartLabel, faces, submit];
}
