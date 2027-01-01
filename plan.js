// Home: what goes out on the coming days, and one line per channel with its rhythm and how long its clips last.
import { button, choice, el, iconButton, icon, thaiDay, writingBox } from "./helpers.js";
import { PLAN_STATES, bangkokTime, changePlan, colourOf, library, live } from "./data.js";
import { face, heading } from "./notes.js";
import { openSheet } from "./sheet.js";
import { videosOf } from "./videos.js";

const DAY = 86400000;
const bangkokDate = time => new Date(time + 7 * 3600000).toISOString().slice(0, 10); // like 2027-01-01
export const today = () => bangkokDate(Date.now());
export const addDays = (date, count) => bangkokDate(bangkokTime(date + "T12:00") + count * DAY);

const EMPTY_PLAN = { perDay: 0, words: "", state: "not started", dates: [] };
const planOf = channel => live.plan.get(channel.s) ?? EMPTY_PLAN;
export const rhythmWords = channel => planOf(channel).perDay ? "วันละ " + planOf(channel).perDay : "วันละ ?";

/* ---------- how many finished clips are left ---------- */
const isPast = post => bangkokTime(post.at) < Date.now();
const isConfirmed = post => Boolean(post.video && library.videos.find(video => video.id === post.video)?.status === "posted");

export function stockOf(channel) {
  const finished = videosOf(channel).filter(video => video.approved);
  const waiting = finished.filter(video => video.status !== "posted");
  const ready = waiting.length;
  const { perDay } = planOf(channel);
  return { ready, waiting, days: perDay ? Math.floor(ready / perDay) : 0 };
}

/* ---------- the coming days ---------- */
const DAYS_SHOWN = 7;

// For every day: the posts with a set time, and for a channel that is posting, the ones without a time or without a clip.
function comingDays() {
  const days = Array.from({ length: DAYS_SHOWN }, (_, index) => ({ date: addDays(today(), index), posts: [] }));
  for (const channel of library.channels) {
    const { dates, perDay, state } = planOf(channel);
    let unplanned = Math.max(0, stockOf(channel).ready - dates.filter(post => !isConfirmed(post) && post.video).length);
    for (const { date, posts } of days) {
      const set = dates.filter(post => post.at.startsWith(date));
      posts.push(...set.map(post => ({ channel, time: post.at.slice(11, 16), isDone: isConfirmed(post), late: isPast(post) && !isConfirmed(post), video: library.videos.find(video => video.id === post.video) })));
      if (state !== "posting") continue;
      const missing = Math.max(0, perDay - set.length);
      const withClip = Math.min(missing, Math.max(0, unplanned));
      unplanned -= withClip;
      if (withClip) posts.push({ channel, count: withClip });
      if (missing > withClip) posts.push({ channel, short: missing - withClip });
    }
  }
  for (const { posts } of days) posts.sort((a, b) => (a.time ?? "99") < (b.time ?? "99") ? -1 : 1);
  return days;
}

const SHORT_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
function dayNote({ date, posts }, index) {
  const name = ["วันนี้", "พรุ่งนี้"][index] ?? SHORT_DAYS[new Date(date + "T12:00Z").getUTCDay()];
  const channels = [...new Set(posts.map(post => post.channel))];
  return el("section", { className: "day" + (index === 0 ? " today" : "") },
    el("h2", {}, name, el("small", {}, String(Number(date.slice(8))))),
    channels.length ? channels.map(channel => dayLine(channel, posts.filter(post => post.channel === channel))) : el("p", {}, live.loaded ? "ว่าง" : ""));
}

// One channel on one day: its set times, and how many clips it still needs.
const dayLine = (channel, posts) => el("button", { type: "button", className: "post", style: colourOf(channel), title: channel.n + ": " + posts.map(post => [post.time, postWords(post)].filter(Boolean).join(" ")).join(", "), onclick: () => openPlan(channel) },
  face(channel), el("span", {}, posts.map(post => el("span", { className: post.isDone ? "done" : (post.short || post.late) ? "short" : "" }, post.isDone && icon("done"), post.late && "!", post.time ?? postWords(post)))));

const postWords = post => post.late ? "เลยเวลา ยังไม่ยืนยัน: " + (post.video?.name ?? post.channel.n) : post.short ? `ขาด ${post.short}` : post.count ? `${post.count} คลิป` : post.video?.name ?? post.channel.n;

export const daysStrip = () => el("div", { className: "days" }, comingDays().map(dayNote));

// Every post that is set and still to come, for the search.
export const comingPosts = () => library.channels.flatMap(channel => planOf(channel).dates.filter(post => !isConfirmed(post)).map(post => ({ ...post, channel })));

/* ---------- one line per channel ---------- */
export function planGroups() {
  const inState = state => library.channels.filter(channel => planOf(channel).state === state).sort((a, b) => stockOf(b).ready - stockOf(a).ready);
  return Object.entries(PLAN_STATES).map(([state, label]) => {
    const channels = inState(state);
    return channels.length > 0 && el("section", { className: "plan-group " + state.replace(" ", "-") }, heading(label, channels.length), el("div", { className: "paper" }, channels.map(planRow)));
  });
}

function stockWords(channel) {
  const { ready, days } = stockOf(channel);
  const { state, dates } = planOf(channel);
  if (!ready) return [el("span", { className: "none" }, "ไม่มีคลิป")];
  const postedToday = dates.filter(post => post.at.startsWith(today()) && isConfirmed(post)).length;
  const lastDay = addDays(today(), Math.floor((ready + postedToday) / (planOf(channel).perDay || 1)) - 1);
  return [el("b", {}, ready + " คลิป"), days > 0 && el("small", {}, state === "posting" ? "ถึง " + thaiDay(lastDay) : `พอ ${days} วัน`)];
}

export const planRow = channel => el("button", { type: "button", className: "plan-row", style: colourOf(channel), "data-key": "plan/" + channel.s, onclick: () => openPlan(channel) },
  face(channel), el("strong", {}, channel.n), el("span", { className: "rhythm" }, rhythmWords(channel)), el("span", { className: "stock" }, stockWords(channel)));

/* ---------- changing the plan of one channel ---------- */
export const openPlan = channel => openSheet("plan/" + channel.s, () => planSheet(channel));

function planSheet(channel) {
  const { perDay, state, words, dates } = planOf(channel);
  const setPerDay = count => changePlan(channel, { perDay: Math.max(0, count) });
  return [
    el("div", { className: "sheet-tape", style: colourOf(channel) }, face(channel), el("a", { href: "#kit-" + channel.s }, channel.n)),
    el("div", { className: "stepper" }, el("span", {}, "วันละ"), iconButton("less", "ลด", () => setPerDay(perDay - 1)), el("output", {}, String(perDay)), iconButton("add", "เพิ่ม", () => setPerDay(perDay + 1)), el("span", {}, "คลิป")),
    el("div", { className: "segments", role: "group", "aria-label": "สถานะ" }, Object.entries(PLAN_STATES).map(([name, label]) =>
      el("button", { type: "button", "aria-pressed": String(name === state), onclick: () => name !== state && changePlan(channel, { state: name }, "เปลี่ยนเป็น" + label) }, label))),
    writingBox("จดเพิ่ม", words, text => changePlan(channel, { words: text }, "บันทึกแล้ว"), "details"),
    el("h3", {}, "เวลาลง"),
    el("div", { className: "times" }, dates.filter(post => !isConfirmed(post)).sort((a, b) => a.at < b.at ? -1 : 1).map(post => timeRow(channel, post, dates))),
    newTime(channel, dates),
  ];
}

function timeRow(channel, post, dates) {
  const waiting = stockOf(channel).waiting;
  const isTaken = video => dates.some(other => other !== post && other.video === video.id);
  const pickVideo = event => changePlan(channel, { dates: dates.map(other => other === post ? { ...post, video: event.target.value } : other) }, "เลือกคลิปแล้ว");
  const when = `${thaiDay(post.at, { weekday: "narrow" })}. ${thaiDay(post.at)} ${post.at.slice(11, 16)}`;
  return el("div", { className: "time-row" }, el("time", {}, when + (isPast(post) ? " · เลยเวลา ยังไม่ยืนยัน" : " · วางแผน")),
    choice({ "aria-label": "คลิป " + when, onchange: pickVideo }, [["", "เลือกคลิป"], ...waiting.filter(video => !isTaken(video)).map(video => [video.id, video.name])], post.video ?? ""),
    iconButton("close", "เอาออก " + when, () => changePlan(channel, { dates: dates.filter(other => other !== post) }, "เอาออกแล้ว")));
}

function newTime(channel, dates) {
  const box = el("input", { type: "datetime-local", "aria-label": "วันและเวลา", value: `${addDays(today(), 1)}T20:00` });
  return el("div", { className: "new-time" }, box, button("เพิ่มเวลา", () => box.value && changePlan(channel, { dates: [...dates, { at: box.value.slice(0, 16) }] }, "เพิ่มเวลาแล้ว"), "quiet"));
}
