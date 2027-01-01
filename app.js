// The page: which place you are in, the row of channels and choices on top, and what redraws when.
import { byId, el, finishTyping, icon, iconButton, isTyping } from "./helpers.js";
import { STAGES, colourOf, library, live, onLiveChange, readAll } from "./data.js";
import * as store from "./store.js";
import { keyScreen } from "./key.js";
import { answersView } from "./find.js";
import { isDragging, whenDragEnds } from "./drag.js";
import { guidesGroup } from "./guides.js";
import { channelsView, kitView } from "./kit.js";
import { makingGroup } from "./making.js";
import { activityGroup } from "./activity.js";
import { face, ideasLayout, ideasView, noteCount, openNewNote, setUpChannelOptions, showAsBoard, shownStage } from "./notes.js";
import { daysStrip, planGroups } from "./plan.js";
import { closeSheet, drawSheet, markOpen, openKey } from "./sheet.js";
import { FILTER_NAMES, VIDEO_FILTERS, showAsPictures, shownVideos, videosOf, videosView } from "./videos.js";

const wall = byId("wall");

/* ---------- where you are: #home, #ideas, #ideas-NAME, #videos, #kit, #kit-NAME, #search ---------- */
const PLACES = { home: "หน้าแรก", ideas: "ไอเดีย", videos: "คลิป", kit: "ช่อง", search: "ค้นหา" };

function place() {
  const [view, short] = location.hash.slice(1).split("-");
  const channelNamed = name => library.channels.find(channel => channel.s === name);
  if (channelNamed(view)) return { view: "kit", channel: channelNamed(view) }; // an old link like #NAME
  return { view: view in PLACES ? view : "home", channel: channelNamed(short) };
}

const VIEWS = {
  home: () => [activityGroup(), daysStrip(), el("div", { className: "home-columns" }, el("div", {}, planGroups()), el("div", {}, makingGroup(), guidesGroup()))],
  ideas: ({ channel }) => ideasView(channel),
  videos: ({ channel }) => videosView(channel),
  kit: ({ channel }) => channel ? kitView(channel) : channelsView(),
  search: () => answersView(searchBox.value),
};

/* ---------- the choices on top ---------- */
const chip = (label, isOn, count, choose, more = {}) => el("button", { type: "button", "aria-pressed": String(isOn), onclick: () => {
  choose();
  draw();
  scrollTo(0, 0);
}, ...more }, label, count > 0 && el("small", {}, String(count)));

const stageChip = channel => ([stage, label]) => chip(label, shownStage.name === stage, noteCount(stage, channel), () => { shownStage.name = stage; }, stage && { "data-drop-stage": stage });
const CHIPS = {
  ideas: ({ channel }) => [
    ...Object.entries({ "": "ทั้งหมด", ...STAGES }).map(stageChip(channel)),
    iconButton(ideasLayout.asBoard ? "rows" : "board", ideasLayout.asBoard ? "ดูเป็นแถว" : "ดูเป็นบอร์ด", () => {
      showAsBoard(!ideasLayout.asBoard);
      draw();
    }, "switch"),
  ],
  videos: ({ channel }) => [
    ...Object.entries(FILTER_NAMES).map(([name, label]) => chip(label, shownVideos.filter === name, videosOf(channel).filter(VIDEO_FILTERS[name]).length, () => { shownVideos.filter = name; })),
    iconButton(shownVideos.asPictures ? "rows" : "grid", shownVideos.asPictures ? "ดูเป็นแถว" : "ดูเป็นรูป", () => {
      showAsPictures(!shownVideos.asPictures);
      draw();
    }, "switch"),
  ],
};

const searchBox = el("input", { id: "search", type: "search", placeholder: "ค้นไอเดีย คลิป ข้อความ", "aria-label": "ค้นหา", autocomplete: "off", enterKeyHint: "search" });
searchBox.addEventListener("input", () => {
  drawWall();
  scrollTo(0, 0);
});
searchBox.addEventListener("keydown", event => { if (event.key === "Enter") searchBox.blur(); });

/* ---------- drawing ---------- */
const placeLink = (view, here) => el("a", { href: "#" + view + (here.channel && ["ideas", "videos", "kit"].includes(view) ? "-" + here.channel.s : ""), "aria-current": view === here.view ? "page" : null },
  icon(view), el("span", {}, PLACES[view]));

function drawChannels(here) {
  const base = ["ideas", "videos"].includes(here.view) ? here.view : "kit";
  const count = channel => base === "ideas" ? noteCount(shownStage.name, channel) : base === "videos" ? videosOf(channel).filter(VIDEO_FILTERS[shownVideos.filter]).length : 0;
  const link = channel => el("a", { href: `#${base}${channel === here.channel ? "" : "-" + channel.s}`, title: channel.n, style: colourOf(channel), "aria-current": channel === here.channel ? "true" : null, "data-drop-channel": channel.s },
    face(channel), el("span", {}, channel.n), count(channel) > 0 && el("small", {}, String(count(channel))));
  byId("channels").replaceChildren(...library.channels.map(link));
}

const flat = content => [content].flat(Infinity).filter(Boolean);
function drawWall() {
  wall.replaceChildren(...flat(VIEWS[place().view](place())));
  markOpen();
}

function draw() {
  const here = place();
  document.body.dataset.view = here.channel || here.view !== "kit" ? here.view : "channels";
  byId("places").replaceChildren(...Object.keys(PLACES).map(view => placeLink(view, here)), iconButton("add", "เพิ่มไอเดีย", () => openNewNote(here.channel ?? null), "add-idea"));
  const kept = byId("channels").scrollLeft;
  drawChannels(here);
  byId("channels").scrollLeft = kept;
  if (here.view !== "search") byId("chips").replaceChildren(...CHIPS[here.view]?.(here) ?? []);
  else if (!searchBox.isConnected) byId("chips").replaceChildren(searchBox);
  drawWall();
}

// A change that arrives waits while you type, drag or have a list open.
let waiting;
function drawWhenQuiet() {
  clearTimeout(waiting);
  if (isDragging() || isTyping() && document.activeElement !== searchBox) return waiting = setTimeout(drawWhenQuiet, 200);
  draw();
  if (/^(note|plan|making|writing|engine|activity)\//.test(openKey() ?? "")) drawSheet();
}
addEventListener("change", event => { if (event.target.matches("select")) event.target.blur(); });
onLiveChange(drawWhenQuiet);
whenDragEnds(draw);

/* ---------- moving around ---------- */
const scrollPlaces = {};
let shownAddress = "";
let followedLink = false;

function changePlace() {
  if (openKey()) closeSheet();
  draw();
  shownAddress = location.hash;
  scrollTo(0, followedLink ? 0 : scrollPlaces[shownAddress] ?? 0); // going back returns to where you were
  followedLink = false;
  byId("channels").querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
}

document.addEventListener("click", event => {
  const link = event.target.closest?.('a[href^="#"]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const address = link.getAttribute("href");
  followedLink = true;
  if (address === location.hash && address.startsWith("#kit-")) location.hash = "#kit"; // the channel place pressed again shows all channels
  else if (address === location.hash) changePlace();
  else location.hash = address;
  if (address === "#search") {
    changePlace(); // now, not at the next event: a phone shows its keyboard only inside the press
    searchBox.focus();
  }
});
addEventListener("scroll", () => { if (shownAddress === location.hash) scrollPlaces[shownAddress] = scrollY; }, { passive: true });
addEventListener("hashchange", () => { if (shownAddress !== location.hash) changePlace(); });

addEventListener("keydown", event => {
  if (event.key === "Escape" && openKey() && !event.defaultPrevented) return closeSheet();
  if (isTyping()) return;
  if (event.key === "/" || event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    location.hash = "search";
    changePlace();
    searchBox.focus();
  } else if (event.key.toLowerCase() === "n" && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    openNewNote(place().channel ?? null);
  }
});

/* ---------- start ---------- */
// The parts of the look that belong to the channels come with the data.
const looks = document.head.appendChild(el("style"));
const grounds = document.head.appendChild(el("style"));
function dress() {
  const site = store.file("site.json");
  byId("brand").textContent = document.title = site?.name ?? "Board";
  const css = store.file("looks.css") ?? "";
  if (looks.textContent !== css) looks.textContent = css;
}
// Each channel's ground is a picture too. It comes after the first drawing.
async function layGrounds() {
  const lines = await Promise.all(library.channels.map(channel => store.urlOf(`media/img/${channel.s}-ground.jpg`).then(url => `[data-look="${CSS.escape(channel.s)}"]{--ground:url("${url}")}`, () => "")));
  if (grounds.textContent !== lines.join("")) grounds.textContent = lines.join("");
}

const PROBLEMS = { "bad key": "กุญแจหมดอายุหรือใช้ไม่ได้แล้ว", "no access": "กุญแจนี้เปิดข้อมูลไม่ได้", "not found": "กุญแจนี้เปิดข้อมูลไม่ได้", offline: "ไม่มีเน็ต", wait: "GitHub ให้รอสักพักแล้วเปิดใหม่" };
function showKeyScreen(words) {
  document.body.dataset.view = "key";
  wall.replaceChildren(keyScreen(words));
}

// The lettering comes after the words, so that a slow line never holds up the page.
document.head.append(el("link", { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Anuphan:wght@400;500;600&family=Playpen+Sans+Thai:wght@500;600&display=swap" }));

async function start() {
  if (top !== self && !document.querySelector('meta[name="read-only-copy"]')) return; // never inside another site's page
  byId("connection").textContent = "กำลังเปิด";
  let first = true;
  const arrived = () => {
    readAll();
    dress();
    setUpChannelOptions();
    if (first) return;
    drawWhenQuiet();
    layGrounds();
  };
  try {
    if (await store.start(arrived) === "key") {
      byId("connection").textContent = "";
      return showKeyScreen();
    }
  } catch (problem) {
    byId("connection").textContent = "";
    return showKeyScreen(PROBLEMS[problem.code] ?? "เปิดไม่ขึ้น ลองใหม่อีกที");
  }
  byId("connection").textContent = "";
  arrived();
  first = false;
  changePlace();
  performance.mark("first view");
  layGrounds();
}
start();
