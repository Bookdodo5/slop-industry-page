// The paper that shows one thing in full. On a phone it comes up from the bottom, on a computer it stands in the middle. The page goes dark behind it.
import { byId, finishTyping } from "./helpers.js";

const sheet = byId("sheet");
const paper = byId("sheet-paper");
const isWide = matchMedia("(min-width: 1000px)");
let shown = null; // { key, make }: which thing is open, and what draws it

export const openKey = () => shown?.key;

// key is like "note/8s5v". make returns what is on the paper, or null when the thing is gone.
export function openSheet(key, make) {
  finishTyping();
  shown = { key, make };
  drawSheet();
  if (!shown) return;
  if (!sheet.open) sheet.showModal();
  paper.scrollTop = 0;
  document.body.classList.add("has-sheet");
  markOpen();
}

export function drawSheet() {
  if (!shown) return;
  const content = shown.make();
  if (!content) return closeSheet();
  sheet.dataset.kind = shown.key.split("/")[0];
  const pressed = document.activeElement?.closest("#sheet-paper button")?.getAttribute("aria-label");
  paper.replaceChildren(...[content].flat(Infinity).filter(Boolean));
  if (pressed) [...paper.querySelectorAll("button")].find(button => button.getAttribute("aria-label") === pressed)?.focus();
}

export function closeSheet() {
  finishTyping(); // what you typed is saved when its box is left
  sheet.close();
}

export function markOpen() {
  for (const row of document.querySelectorAll("[data-key]")) row.classList.toggle("is-shown", row.dataset.key === shown?.key);
}

sheet.addEventListener("cancel", finishTyping);
sheet.addEventListener("close", () => {
  shown = null;
  document.body.classList.remove("has-sheet");
  document.body.append(byId("toast"));
  paper.replaceChildren(); // stops a playing video
  markOpen();
});
sheet.addEventListener("click", event => { if (event.target === sheet) closeSheet(); }); // beside the paper
isWide.addEventListener("change", () => { if (sheet.open) closeSheet(); });
byId("sheet-close").onclick = closeSheet;

/* ---------- pulling it down by its handle ---------- */
const handle = byId("sheet-handle");
let from = null;
handle.addEventListener("pointerdown", event => {
  if (isWide.matches || event.target.closest("button")) return;
  from = event.clientY;
  handle.setPointerCapture(event.pointerId);
});
handle.addEventListener("pointermove", event => {
  if (from !== null) sheet.style.transform = `translateY(${Math.max(0, event.clientY - from)}px)`;
});
for (const release of ["pointerup", "pointercancel"]) handle.addEventListener(release, event => {
  if (from === null) return;
  const pulled = event.clientY - from;
  from = null;
  sheet.style.transform = "";
  if (release === "pointerup" && pulled > 90) closeSheet();
});
