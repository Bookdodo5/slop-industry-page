// Everything the page knows, read from the records in store.js:
// channels (kit texts), videos (approved videos), kit (upload texts), rules (how each channel is made), ideas,
// batches and updates (progress), plan (how often each channel posts) and posted (marked as posted here).
import { toast } from "./helpers.js";
import * as store from "./store.js";
import {plotDevelopmentRows,sameSource,decisionShape,beatIds,policyShape,sameTarget,episodePolicyTarget,activePolicy} from "./plot-progress.mjs";
import { swapLines } from "./docs.js";
import { canReview, matchesReview, reviewIdentity, reviewState, reviewTime } from "./preview.js";
import { releaseGate } from "./qc-gate.js";

// Highlights are cut from a main video, so they stand in that video's own list and are never counted as videos.
export const library = { channels: [], videos: [], highlights: [], groups: {}, pages: [] };

export function colourOf(channel) {
  const [colour, writing] = channel?.colour ?? ["#d9d4c0", "#1b2a24"];
  return `--channel:${colour};--on-channel:${writing}`;
}
// The rest of a channel's look is in data/looks.css under [data-look].
export const lookOf = channel => channel ? { "data-look": channel.s, style: colourOf(channel) } : { style: colourOf() };
export const live = { loaded: false, notes: [], batches: [], plan: new Map(), posted: new Map(), rules: [] };

// The words the records hold, and how the page says them.
export const STAGES = { raw: "ยังไม่ทำ", "in work": "กำลังทำ", finished: "เสร็จแล้ว", uploaded: "ลงแล้ว", dropped: "ทิ้งแล้ว" };
const OLD_STAGES = { picked: "in work", used: "uploaded" };
const STEPS = ["Script", "Voices", "Scenes", "Drawing", "Check", "Ready", "Approved"];
export const STEP_NAMES = ["บท", "เสียง", "ฉาก", "วาด", "ตรวจ", "รอดู", "ผ่าน"];

const inOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.id < b.id ? -1 : 1);

// Called at the start and each time something newer arrives.
export function readAll() {
  // A record that lacks what the page needs is left out, so that one bad file can't stop the rest.
  const whole = (folder, ...fields) => store.all(folder).filter(one => fields.every(field => one[field] !== undefined)).sort(inOrder);
  library.channels = whole("channels", "s", "n", "h", "x", "p");
  library.pages = store.file("site.json")?.pages ?? [];
  live.batches = readProgress(whole("batches", "ordered"), whole("updates", "at", "batch"));
  const audits = new Map(store.all("qc").map(record => [record.id, record]));
  // Replay history before applying the release gate so old exact owner approvals stay approved.
  for (const batch of live.batches) for (const video of batch.videos) if (video.step === "Ready") {
    const gate = releaseGate(video, audits.get(video.qcId), store.mediaBlobSha);
    video.qcPass = gate.ok;
    video.audioUnverified = gate.audioUnverified === true;
    video.qcSha = store.recordSha("qc/" + video.qcId + ".json");
    video.qcState = gate.state;
    video.qcReason = gate.reason;
    if (!gate.ok) Object.assign(video, { step: "Check", place: STEPS.indexOf("Check"), preview: "", reviewSource: "", qcBlocked: true });
  }
  live.plan = new Map(store.all("plan").map(readPlan));
  live.posted = new Map(store.all("posted").map(mark => [mark.id, mark]));
  live.notes = store.all("ideas").map(readNote).sort(noteOrder);
  live.loaded = true;
  const all = joinVideos(whole("videos", "ch", "name", "sec"), whole("kit", "ch", "where", "name", "cover", "desc")).filter(video => video.channel);
  for (const video of all) {
    video.parent = mainOf(video, all);
    video.parent?.highlights.push(video);
  }
  library.videos = all.filter(video => !video.parent);
  library.highlights = all.filter(video => video.parent);
}

// Upload texts may shorten a name, so the start of a name is enough.
export const channelNamed = name => name ? library.channels.find(channel => channel.n.startsWith(name)) : undefined;

// One entry per video. The upload texts for YouTube, Instagram and Facebook of one video share its cover.
function joinVideos(approved, uploads) {
  const videos = new Map(approved.map(video => [video.id, { ...video, uploads: [] }]));
  for (const upload of uploads) {
    const id = upload.cover.replace(/^c\/|\.jpg$/g, "");
    if (!videos.has(id)) videos.set(id, { id, ch: upload.ch, name: upload.name, about: "", sec: upload.sec, ok: "", posted: "", uploads: [] });
    videos.get(id).uploads.push(upload);
  }
  return [...videos.values()].map(describeVideo).sort((a, b) => channelPlace(a) - channelPlace(b) || b.wide - a.wide);
}

// A highlight names its main video in "parent", or in "set" as the older upload texts do. Without one it stands by itself.
function mainOf(video, all) {
  if (!video.uploads.length || video.uploads.some(upload => upload.kind !== "highlight")) return undefined;
  const names = video.uploads.flatMap(upload => [upload.parent, upload.set]);
  return all.find(other => other !== video && names.includes(other.id));
}
export const videoWithId = id => [...library.videos, ...library.highlights].find(video => video.id === id);

const channelPlace = video => library.channels.indexOf(video.channel);

function describeVideo(video) {
  return {
    ...video,
    highlights: [],
    channel: channelNamed(video.ch),
    wide: video.uploads.some(upload => upload.kind === "film"),
    approved: !video.uploads.some(upload => upload.wait),
    get status() {
      const places = this.uploads.length ? this.uploads : [this];
      const count = places.filter(place => postedAt(place, this)).length;
      return count === 0 ? "not posted" : count < places.length ? "partly posted" : "posted";
    },
  };
}

// A planned time is never evidence of publication. Only a recorded confirmation counts.
export const postedAt = (upload, video) => live.posted.has(upload.id) ? String(live.posted.get(upload.id).at ?? "")
  : upload.posted || (upload === video ? video.posted : "") || "";
export const postLink = (upload, video) => live.posted.get(upload.id)?.link || upload.link || "";

/* ---------- saving ---------- */
const PROBLEMS = { copy: "หน้านี้เป็นตัวอย่าง ดูได้อย่างเดียว", offline: "ไม่มีเน็ต ยังไม่ได้บันทึก", "bad key": "กุญแจหมดอายุหรือใช้ไม่ได้ ยังไม่ได้บันทึก", "no access": "กุญแจนี้แก้ไม่ได้ ต้องเปิดสิทธิ์ Contents แบบ Read and write", wait: "GitHub ให้รอสักพัก ยังไม่ได้บันทึก" };
const listeners = new Set();
export const onLiveChange = listener => listeners.add(listener);
function redraw() {
  readAll();
  for (const listener of listeners) listener();
}

// Shows the change at once. When it can't be saved, the old words come back and retry is offered.
async function save(folder, id, changes, { message, undo, retry } = {}) {
  const saving = store.save(folder, id, changes);
  redraw();
  try {
    const { overwrote } = await saving;
    if (overwrote) toast("มีคนแก้ตรงนี้พร้อมกัน ใช้ของคุณแล้ว ของเขายังอยู่ในประวัติ");
    else if (message) toast(message, undo && "เลิกทำ", undo);
    return true;
  } catch (problem) {
    redraw();
    toast(PROBLEMS[problem.code] ?? "ยังไม่ได้บันทึก", retry && "ลองใหม่", retry);
    return false;
  }
}
const oldValues = (changes, before, empty = "") => Object.fromEntries(Object.keys(changes).map(field => [field, before?.[field] ?? empty]));

/* ---------- ideas ---------- */
const lower = value => String(value ?? "").trim().toLowerCase();

function readNote(card) {
  const stage = lower(card.stage);
  const created = Date.parse(card.created) || 0;
  return {
    id: card.id,
    saved: card, // exactly what the record holds
    text: String(card.text ?? ""),
    note: String(card.note ?? ""),
    from: String(card.from ?? ""),
    channel: library.channels.find(channel => lower(channel.n) === lower(card.channel)),
    stage: OLD_STAGES[stage] ?? (stage in STAGES ? stage : "raw"),
    pin: card.pin === true,
    created,
    order: Number.isFinite(card.order) ? card.order : -created / 1000,
  };
}

const noteOrder = (a, b) => b.pin - a.pin || a.order - b.order || (a.id < b.id ? -1 : 1);

export const noteWithId = id => live.notes.find(note => note.id === id);

export const changeNote = (id, changes, message) => save("ideas", id, changes, {
  message, undo: ((old) => () => changeNote(id, old))(oldValues(changes, noteWithId(id)?.saved)), retry: () => changeNote(id, changes, message),
});

export async function orderProduction(note, feedback) {
  const requestId = "owner-order-" + store.newId();
  await store.saveOwnerOrder(note.id, (login, current) => {
    if (current.stage !== "picked" || current.productionRequest || !current.channel || current.text !== note.saved.text || current.channel !== note.saved.channel) throw new store.Problem("changed order");
    return { productionRequest: { requestId, requestedAt: new Date().toISOString(), requestedBy: login, note: String(feedback ?? "").trim(), state: "queued" } };
  });
  redraw();
}

// Returns the texts that could not be saved, so their words can stay in the box.
export async function addNotes(texts, fields) {
  const now = Date.now();
  const results = await Promise.all(texts.map((text, index) => save("ideas", store.newId(), {
    kind: "idea", stage: "raw", note: "", from: "", pin: false,
    created: new Date(now).toISOString(),
    order: -now / 1000 - (texts.length - index) / 1000, // new notes go on top, in the order they were typed
    ...fields, text,
  })));
  return texts.filter((_, index) => !results[index]);
}

export const dropNote = note => changeNote(note.id, { stage: "dropped", was: note.saved.stage ?? "raw" }, "ทิ้งแล้ว");
export function putBack(note) {
  const was = lower(note.saved.was);
  return changeNote(note.id, { stage: was && was !== "dropped" ? note.saved.was : "raw" }, "เอากลับมาแล้ว");
}

/* ---------- the posting plan: one document per channel, named by its short name ---------- */
export const PLAN_STATES = { posting: "กำลังลง", "not started": "รอเริ่ม", paused: "พัก" };

function readPlan(saved) {
  return [saved.id, {
    saved,
    perDay: Number(saved.perDay) || 0,
    words: String(saved.words ?? ""),
    state: saved.state in PLAN_STATES ? saved.state : "not started",
    dates: (saved.dates ?? []).filter(date => bangkokTime(date.at)), // posts with a set time, like { at: "2027-01-01T08:00" }
  }];
}

export const changePlan = (channel, changes, message) => save("plan", channel.s, { ...!live.plan.has(channel.s) && { dates: [] }, ...changes }, {
  message, undo: ((old) => () => changePlan(channel, old))(oldValues(changes, live.plan.get(channel.s)?.saved)), retry: () => changePlan(channel, changes, message),
});

const bangkokNow = () => new Date(Date.now() + 7 * 3600000).toISOString();

/* ---------- marked as posted on this page: one record per upload ---------- */
export const markPosted = (upload, isPosted) => save("posted", upload.id, { at: isPosted ? bangkokNow().slice(0, 16).replace("T", ", ") : "" });

/* ---------- progress ---------- */
// Times are written in Bangkok time, like 2026-12-30T19:45.
export function bangkokTime(text) {
  return Date.parse(String(text).slice(0, 16) + ":00+07:00") || 0;
}

function readProgress(batches, updates) {
  const inOrder = updates.filter(update => reviewTime(update.at))
    .sort((a, b) => reviewTime(a.at) - reviewTime(b.at) || (a.id < b.id ? -1 : 1));
  return batches.map(batch => readBatch(batch, inOrder.filter(update => update.batch === batch.id)))
    .sort((a, b) => b.ordered - a.ordered || (a.id < b.id ? -1 : 1));
}

function readBatch(batch, updates) {
  const channel = library.channels.find(one => one.n === batch.channel);
  const videos = (batch.videos ?? []).map((title, index) => {
    const video = { id: `${batch.id}-${index + 1}`, batch: batch.id, number: index + 1, agent: String(batch.agent ?? ""), recordedBy: String(batch.by ?? ""), title: String(title), channel, step: "Script", place: 0, changed: bangkokTime(batch.ordered) };
      video.policyTarget=episodePolicyTarget(batch.id,index+1,title,batch.ordered);
      video.reviewPolicy=activePolicy(batch.reviewPolicies?.[index+1],video.policyTarget);
    for (const update of updates) applyUpdate(video, update, index + 1);
    if (batch.closed) Object.assign(video, { step: "Approved", place: 6, note: "", preview: "", reviewSource: "" });
    return video;
  });
  const lines = updates.filter(update => update.line != null);
  return { id: batch.id, order: String(batch.order ?? "Videos"), ordered: bangkokTime(batch.ordered), channel, line: lines.at(-1)?.line ?? "", videos };
}

function applyUpdate(video, update, number) {
  const news = update.v?.[number] ?? update.v?.all;
  if (!news || !matchesReview(video, news)) return;
  if (STEPS.includes(news.step)) video.place = STEPS.indexOf(news.step);
  else if (news.step === "Fixing") video.place = STEPS.indexOf("Check"); // Stuck stays at the step it was on
  Object.assign(video, {
    ...reviewState(video, news, update.id),
    agent: news.agent === undefined ? video.agent : String(news.agent),
    recordedBy: String(update.by ?? video.recordedBy ?? ""),
    step: news.step ?? video.step,
    count: Number(news.n) || 0,
    total: Number(news.of) || 0,
    note: String(news.note ?? ""),
    changed: bangkokTime(update.at),
  });
}

// Only the authenticated repo owner's deliberate action may submit an exact-version review.
export async function submitReview(video, decision, note) {
  if (!canReview(video) || !["Approved", "Fixing"].includes(decision)) throw new store.Problem("changed review");
  const words = String(note ?? "").trim();
  if (decision === "Fixing" && !words) throw new store.Problem("review note");
  const identity = reviewIdentity(video);
  const id = "owner-review-" + store.newId();
  await store.saveOwnerReview(id, login => {
    readAll();
    const current = live.batches.flatMap(batch => batch.videos).find(one => one.id === video.id);
    const news = { step: decision, ver: identity.version, note: words || "Owner approved this exact preview version in dashboard. Not posted.", review: { ...identity, requestId: id, requestedBy: login, requestedAt: new Date().toISOString() } };
    if (!current || !canReview(current) || !matchesReview(current, news) || identity.qcSha !== current.qcSha) throw new store.Problem("changed review");
    return { batch: video.batch, at: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, -1), v: { [video.number]: news } };
  });
  redraw();
}

/* ---------- the repository's guides: lines of a file become other lines ---------- */
export async function changeFile(path, before, after, near, message) {
  const saving = store.saveFile(path, swapLines(before, after, near), `${after.length > before.length ? "add to" : "change"} ${path}`);
  redraw();
  try {
    await saving;
    redraw();
    toast(message, after.length && "เลิกทำ", () => changeFile(path, after, before, near, "เอาคืนแล้ว"));
    return true;
  } catch (problem) {
    redraw();
    toast(problem.code === "changed" ? "มีคนแก้ข้อนี้ไปแล้ว ดูของใหม่ก่อน" : PROBLEMS[problem.code] ?? "ยังไม่ได้บันทึก");
    return false;
  }
}

const ownerTime=()=>new Date().toISOString();
const bytesHash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");
export async function submitPlotReview(card,decision,checkedBeats,note){
 await store.saveOwnerWorkAction("ideas",card.id,async(login,current,sha)=>{
   const actual=plotDevelopmentRows([{...current,id:card.id}])[0];
   if(!actual||actual.decision||actual.source.kind==="approved-summary"||!sameSource(actual.source,card.source)||actual.plotText!==card.plotText||await bytesHash(actual.plotText)!==actual.source.plotTextSha256)throw new store.Problem("changed review");
   if((actual.narrative?.textSha256??"")!==(card.narrative?.textSha256??"")||actual.narrative&&(JSON.stringify(actual.narrative.blocks)!==JSON.stringify(card.narrative.blocks)||await bytesHash(JSON.stringify(actual.narrative.blocks))!==actual.narrative.textSha256))throw new store.Problem("changed review");
   const ids=beatIds(actual.plotText),checked=[...new Set(checkedBeats)];if(checked.some(id=>!ids.includes(id)))throw new store.Problem("changed review");
   const d={schema:1,id:`owner-plot-${actual.source.fileSha256}`,bankId:card.id,channel:actual.channel,scope:"plot-only",source:actual.source,sourceRecordSha:sha,...actual.narrative&&{reviewNarrativeSha256:actual.narrative.textSha256},decision,checkedBeats:checked,note:String(note??"").trim(),requestedBy:login,requestedAt:ownerTime(),scriptAuthorized:false,productionAuthorized:false,publicationAuthorized:false};
   if(!decisionShape(d,card.id,actual.channel))throw new store.Problem("review note");
   return {plotDecisions:[...(current.plotDecisions??[]),d]};
 },"plot");redraw();}
export async function saveWorkReviewPolicy(target,mode){
 const folder=target.kind==="plot"?"ideas":"batches",id=target.kind==="plot"?target.bankId:target.batchId;
 await store.saveOwnerWorkAction(folder,id,(login,current,sha)=>{
   if(target.kind==="plot"){const actual=plotDevelopmentRows([{...current,id}])[0];if(!actual||!sameTarget(target,actual.target))throw new store.Problem("changed review");}
   else if(!Number.isInteger(target.number)||target.number<1||current.closed||current.videos?.[target.number-1]!==target.title||current.ordered!==target.ordered)throw new store.Problem("changed review");
   const policy={schema:1,id:"owner-policy-"+store.newId(),target,mode,scope:"intermediate-human-only",requestedBy:login,requestedAt:ownerTime(),sourceRecordSha:sha,qualityGatesRequired:true,finalVideoReviewRequired:true,productionAuthorized:false,publicationAuthorized:false};
   if(!policyShape(policy))throw new store.Problem("changed review");
   return folder==="ideas"?{reviewPolicy:policy}:{reviewPolicies:{...(current.reviewPolicies??{}),[target.number]:policy}};
 },"policy");redraw();}
