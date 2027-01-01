// Small tools every other file uses: making elements, icons, copying, saving files, search words.
import { blobOf, has, mode, readyUrl, urlOf } from "./store.js";

export const byId = id => document.getElementById(id);

export function el(tag, properties = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(properties)) {
    if (value === false || value == null) continue;
    if (name in element) element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...children.flat(Infinity).filter(child => child != null && child !== false));
  return element;
}

export const button = (label, onclick, className = "") => el("button", { type: "button", className, onclick }, label);

const ICONS = {
  home: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z",
  ideas: "M6 3.5h12a1 1 0 0 1 1 1V15l-5.500 5.500H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM13.500 20.500V15H19M8.500 8h7M8.500 11.500h5",
  videos: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM10 9v6l5-3z",
  kit: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  search: "M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20 20",
  add: "M12 5v14M5 12h14",
  less: "M5 12h14",
  copy: "M9 8h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3",
  done: "M5 12.500l4.500 4.500L19 7.500",
  close: "M6 6l12 12M18 6L6 18",
  save: "M12 4v11M7 10.500l5 5 5-5M5 20h14",
  pin: "M9 4h6l-1 6 3 3v1.500H7V13l3-3zM12 14.500V20",
  play: "M8 5v14l11-7z",
  rows: "M4 6h16M4 12h16M4 18h16",
  grid: "M4 4h4.500v16H4zM9.800 4h4.500v16H9.800zM15.500 4H20v16h-4.500z",
  more: "M9 6l6 6-6 6",
  board: "M4 4h7v9H4zM13 4h7v6h-7zM4 15h7v5H4zM13 12h7v8h-7z",
  up: "M12 19V6M6.500 11.500L12 6l5.500 5.500",
};
export function icon(name) {
  const holder = document.createElement("template");
  holder.innerHTML = `<svg viewBox="0 0 24 24" class="icon icon-${name}" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  return holder.content.firstChild;
}
export function iconButton(name, label, onclick, className = "") {
  const made = button(icon(name), onclick, "icon-button " + className);
  made.setAttribute("aria-label", label);
  return made;
}

/* ---------- days and times, the way they are said in Thai ---------- */
export const minutes = seconds => Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
export const thaiDay = (date, options = { day: "numeric", month: "short" }) =>
  new Date(date.slice(0, 10) + "T12:00Z").toLocaleDateString("th-TH-u-ca-gregory", { ...options, timeZone: "UTC" });

// Shows the first picture there is, when it comes into view. When there is none, an empty frame stands in its place.
const waiting = new WeakMap();
const nearby = globalThis.IntersectionObserver && new IntersectionObserver(entries => {
  for (const { isIntersecting, target } of entries) if (isIntersecting) {
    nearby.unobserve(target);
    waiting.get(target)();
  }
}, { rootMargin: "400px" });
export function picture(sources, alt = "", className = "") {
  const image = el("img", { alt, className, decoding: "async", draggable: false });
  const give = () => image.replaceWith(el("span", { className: className + " no-picture", role: "img", "aria-label": alt }));
  const path = sources.find(has);
  if (!path) return el("span", { className: className + " no-picture", role: "img", "aria-label": alt });
  const ready = readyUrl(path);
  if (ready) Object.assign(image, { loading: "lazy", onerror: give, src: ready });
  else {
    const load = () => urlOf(path).then(url => { image.src = url; }, give);
    waiting.set(image, load);
    if (nearby) nearby.observe(image); else load();
  }
  return image;
}

/* ---------- message at the bottom, with one button ---------- */
let toastTimer;
export function toast(message, actionLabel, action) {
  const box = byId("toast");
  (document.querySelector("dialog[open]") ?? document.body).append(box); // an open sheet covers everything outside it
  const [words, actionButton] = box.children;
  words.textContent = message;
  actionButton.hidden = !actionLabel;
  actionButton.textContent = actionLabel ?? "";
  actionButton.onclick = () => {
    box.hidden = true;
    action();
  };
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, actionLabel ? 6000 : 2000);
}

/* ---------- one text on one line: its name, how it starts, and a Copy button. A tap opens all of it. ---------- */
export function copyButton(text, name) {
  const made = iconButton("copy", "คัดลอก " + name, async () => {
    try {
      await navigator.clipboard.writeText(text);
      made.replaceChildren(icon("done"));
      made.classList.add("copied");
      setTimeout(() => {
        made.replaceChildren(icon("copy"));
        made.classList.remove("copied");
      }, 1500);
    } catch {
      toast("คัดลอกไม่ได้ กดค้างที่ข้อความแทน");
    }
  });
  return made;
}

// short and full are what shows when it is closed and open. They are the text itself unless something else is given.
export function textRow(name, text, { id, copy = true, short = text, full = text, before } = {}) {
  const words = el("div", { className: "words" }, short);
  const row = el("div", { className: "text-row", id },
    el("div", { className: "text-tap", role: "button", tabIndex: 0, "aria-expanded": "false" }, before, el("div", {}, el("span", { className: "label" }, name), words)),
    copy && copyButton(text, name));
  const tap = row.firstChild;
  const toggle = () => {
    const isOpen = row.classList.toggle("is-open");
    tap.setAttribute("aria-expanded", isOpen);
    words.replaceChildren(...[isOpen ? full : short].flat());
  };
  tap.onclick = event => {
    const isSelecting = String(getSelection()).length > 0;
    if (!isSelecting && !event.target.closest(".words .text-row, .words button, .words a")) toggle();
  };
  tap.onkeydown = event => {
    if (event.target !== tap || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    toggle();
  };
  return row;
}

export const choice = (properties, options, value) => {
  const select = el("select", properties, options.map(([optionValue, label]) => el("option", { value: optionValue }, label)));
  select.value = value;
  return select;
};

// A box that grows with its words. save gets them when you leave the box.
export function writingBox(name, text, save, className = "") {
  const box = el("textarea", { className, rows: 1, value: text, placeholder: name, "aria-label": name });
  const grow = () => {
    box.style.height = "auto";
    box.style.height = box.scrollHeight + "px";
  };
  box.addEventListener("input", grow);
  box.addEventListener("change", () => save(box.value.trim(), box));
  requestAnimationFrame(grow);
  return box;
}
export const isTyping = () => Boolean(document.activeElement?.matches("textarea, input, select"));
export const finishTyping = () => { if (isTyping()) document.activeElement.blur(); };

/* ---------- saving a picture or video ---------- */
export function saveButton(label, paths, filename) {
  const say = words => made.replaceChildren(icon("save"), words);
  const made = button("", async () => {
    const path = paths.find(has);
    if (!path) return say("ไฟล์ไม่อยู่ในชุดนี้");
    if (mode() === "copy") return say("โหลดได้ในลิงก์เว็บจริง");
    made.disabled = true;
    say("กำลังโหลด");
    try {
      const address = URL.createObjectURL(await blobOf(path));
      el("a", { href: address, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(address), 60000);
      say("โหลดแล้ว");
    } catch {
      say("โหลดไม่ได้ ลองใหม่");
    }
    made.disabled = false;
  }, "save");
  say(label);
  return made;
}

/* ---------- searching ---------- */
// Thai can be typed in more than one way and look the same: ํ + า or ำ, เ + เ or แ.
export const plain = text => String(text ?? "").normalize("NFC")
  .replace(/\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, "$1\u0E33")
  .replace(/\u0E33([\u0E48-\u0E4B])/g, "$1\u0E33")
  .replace(/\u0E40\u0E40/g, "\u0E41")
  .toLowerCase();

export const searchWords = query => plain(query).split(/\s+/).filter(Boolean);

export function matches(text, words) {
  const searched = plain(text);
  return words.every(word => searched.includes(word));
}

// Close enough: the word is there with one letter wrong, missing or extra.
export function nearlyMatches(text, words) {
  const searched = plain(text);
  return words.every(word => searched.includes(word) || word.length > 3 && oneLetterOff(searched, word));
}

function oneLetterOff(text, word) {
  const middle = Math.floor(word.length / 2);
  // With one wrong letter, one half of the word is still right. Only look around those places.
  return [[word.slice(0, middle), 0], [word.slice(middle), middle]].some(([half, offset]) => {
    for (let place = text.indexOf(half); place >= 0; place = text.indexOf(half, place + 1)) {
      const start = Math.max(0, place - offset - 1);
      for (let from = start; from <= place - offset + 1; from++) {
        for (const length of [word.length - 1, word.length, word.length + 1]) {
          if (from >= 0 && oneEdit(text.slice(from, from + length), word)) return true;
        }
      }
    }
    return false;
  });
}

function oneEdit(a, b) {
  let same = 0;
  while (same < a.length && a[same] === b[same]) same++;
  const [restA, restB] = [a.slice(same), b.slice(same)];
  return restA.slice(1) === restB.slice(1) || restA === restB.slice(1) || restA.slice(1) === restB;
}

// The text with every searched word marked.
export function marked(text, words) {
  if (!words.length) return [text];
  const pattern = new RegExp("(" + words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
  return text.split(pattern).map((piece, index) => index % 2 ? el("mark", {}, piece) : piece);
}

// How a long text starts when it is closed: from a little before the first word that was searched for.
export function around(text, words) {
  const flat = text.replace(/\s+/g, " ");
  const found = Math.min(...words.map(word => flat.toLowerCase().indexOf(word)).filter(place => place >= 0));
  if (!Number.isFinite(found) || found < 24) return flat;
  const start = flat.lastIndexOf(" ", found - 8);
  const from = start > found - 30 ? start + 1 : found;
  return "…" + flat.slice(from).replace(/^\p{M}+/u, "");
}
