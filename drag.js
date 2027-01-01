// Picking an idea up: it lifts, the others make room, and it stays where you let go.
// Let go on a channel's picture to give it that channel, on a stage to move it there, or between other ideas.
import { STAGES, changeNote, library, noteWithId } from "./data.js";
import { moveToStage } from "./notes.js";

const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let held = null; // the note in your hand
let redraw = () => {};
export const whenDragEnds = draw => { redraw = draw; };
export const isDragging = () => Boolean(held?.lifted);

export function makeDraggable(card, note) {
  card.addEventListener("pointerdown", event => {
    if (event.button || held || event.target.closest("select")) return;
    held = { id: note.id, card, slot: null, startX: event.clientX, startY: event.clientY, pointer: event.pointerId, isTouch: event.pointerType !== "mouse" };
    if (held.isTouch) held.timer = setTimeout(lift, 300); // a short touch still scrolls or writes
  });
}

function lift() {
  const box = held.card.getBoundingClientRect();
  held.slot = held.card.closest(".slot");
  held.offsetX = held.startX - box.left;
  held.offsetY = held.startY - box.top;
  held.lifted = held.card.cloneNode(true);
  held.lifted.classList.add("lifted");
  held.lifted.style.width = box.width + "px";
  document.body.append(held.lifted);
  document.body.classList.add("dragging");
  held.slot.classList.add("gap");
  getSelection().removeAllRanges();
  navigator.vibrate?.(8);
  follow(held.startX, held.startY);
}

function follow(x, y) {
  Object.assign(held, { x, y });
  held.lifted.style.left = x - held.offsetX + "px";
  held.lifted.style.top = y - held.offsetY + "px";
  const under = document.elementFromPoint(x, y);
  const target = under?.closest("[data-drop-channel], [data-drop-stage]") ?? null;
  if (target !== held.target) {
    held.target?.classList.remove("drop-here");
    target?.classList.add("drop-here");
    held.target = target;
  }
  if (!target) makeRoom(under, y);
}

// Moves the gap in the block, so the other notes show where this one will land.
function makeRoom(under, y) {
  const block = under?.closest(".notes");
  if (!block || performance.now() - (held.movedAt ?? 0) < 120) return; // let the notes settle before moving them again
  const slot = under.closest(".slot");
  if (slot === held.slot) return;
  const before = held.slot.nextSibling;
  const oldBlock = held.slot.parentElement;
  if (slot) {
    const box = slot.getBoundingClientRect();
    if (y < box.top + box.height / 2) slot.before(held.slot);
    else slot.after(held.slot);
  } else if (block !== oldBlock || y > held.slot.getBoundingClientRect().bottom) block.append(held.slot);
  if (held.slot.nextSibling !== before || held.slot.parentElement !== oldBlock) {
    held.movedAt = performance.now();
    held.hasMoved = true;
  }
}

function letGo() {
  const { id, target, slot, hasMoved } = held;
  const note = noteWithId(id);
  putDown();
  if (!note) return redraw();
  if (target?.dataset.dropStage) return target.dataset.dropStage === note.stage ? redraw() : moveToStage(note, target.dataset.dropStage);
  if (target) {
    const channel = library.channels.find(one => one.s === target.dataset.dropChannel);
    return channel === note.channel ? redraw() : changeNote(id, { channel: channel?.n ?? "" }, "ย้ายไป " + (channel?.n ?? "ยังไม่มีช่อง"));
  }
  if (!hasMoved) return redraw();
  const near = neighbours(note, slot);
  const changes = changesFor(note, slot, near);
  pushUp(changes.order, near.slice(0, near.indexOf(note)));
  changeNote(id, changes, changes.channel ? "ย้ายไป " + changes.channel : changes.stage ? "ย้ายไป " + STAGES[changes.stage] : "ย้ายแล้ว");
}

const neighbours = (note, slot) => [...slot.parentElement.querySelectorAll("[data-note]")].map(card => noteWithId(card.dataset.note))
  .filter(other => other && (other === note || other.pin === note.pin)); // pinned notes always come first

function changesFor(note, slot, near) {
  const { stage, channelName } = slot.parentElement.dataset;
  const place = near.indexOf(note);
  const [above, below] = [near[place - 1], near[place + 1]];
  const changes = { order: above && below ? Math.min((above.order + below.order) / 2, below.order - STEP) : below ? below.order - 1 : above ? above.order + 1 : note.order };
  if (stage && stage !== note.stage) changes.stage = stage; // a piece of the board holds every stage
  if (stage === "dropped" && note.stage !== "dropped") changes.was = note.saved.stage;
  if (channelName !== (note.channel?.n ?? "")) changes.channel = channelName;
  return changes;
}

// Notes put up in the same moment share one order. Those above the new place move up a little, so the place is free.
const STEP = 0.0001;
function pushUp(order, above) {
  for (const other of above.reverse()) {
    if (other.order < order) return;
    order -= STEP;
    changeNote(other.id, { order });
  }
}

// The lifted paper glides to its place and is gone.
function putDown() {
  const { lifted, slot, target } = held;
  held = null;
  target?.classList.remove("drop-here");
  document.body.classList.remove("dragging");
  const end = (target ?? slot).getBoundingClientRect();
  slot.classList.remove("gap");
  if (isCalm() || !lifted.animate) return lifted.remove();
  lifted.animate({ left: end.left + "px", top: end.top + "px", scale: target ? 0.3 : 1, opacity: target ? 0 : 1, rotate: "0deg" }, { duration: 150, easing: "ease-out" }).onfinish = () => lifted.remove();
}

function cancel() {
  clearTimeout(held?.timer);
  if (held?.lifted) {
    held.target?.classList.remove("drop-here");
    held.target = null;
    putDown();
    redraw();
  }
  held = null;
}

addEventListener("pointermove", event => {
  if (!held || event.pointerId !== held.pointer) return;
  if (held.lifted) return follow(event.clientX, event.clientY);
  if (Math.hypot(event.clientX - held.startX, event.clientY - held.startY) < 6) return;
  if (held.isTouch) cancel(); // this finger is scrolling
  else lift();
});
addEventListener("pointerup", event => {
  if (!held || event.pointerId !== held.pointer) return;
  clearTimeout(held.timer);
  if (!held.lifted) {
    held = null;
    return;
  }
  letGo();
  // The press that ends a drag must not start writing.
  const swallow = click => { click.stopPropagation(); click.preventDefault(); };
  addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => removeEventListener("click", swallow, true), 50);
});
addEventListener("pointercancel", cancel);
addEventListener("keydown", event => { if (event.key === "Escape" && held) cancel(); });
document.addEventListener("touchmove", event => { if (held?.lifted) event.preventDefault(); }, { passive: false });
document.addEventListener("selectstart", event => { if (held && !held.isTouch) event.preventDefault(); });
document.addEventListener("contextmenu", event => { if (held?.isTouch) event.preventDefault(); });

// Near the top or bottom edge the list scrolls by itself.
setInterval(() => {
  if (!held?.lifted || held.target) return;
  const fromTop = held.y - 110;
  const fromBottom = innerHeight - 70 - held.y;
  const push = fromTop < 50 ? (fromTop - 50) / 4 : fromBottom < 50 ? (50 - fromBottom) / 4 : 0;
  if (!push) return;
  scrollBy(0, push);
  follow(held.x, held.y);
}, 16);
