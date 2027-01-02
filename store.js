// Where the page's things are kept: one small JSON file per record in a private Git repository.
// Three ways to reach it: GitHub with your own key, the small server in this folder (serve.mjs), or a read-only copy.
// Everything opens from the copy kept in this browser first and is brought up to date behind it.

const FOLDER = document.querySelector('meta[name="page-folder"]')?.content || "common/page"; // where the page stands in the private repository
const KEEP = "board-v1";
const SETTINGS = "board-key";
const records = new Map(); // "data/ideas/abc.json" -> { sha, data }
let media = new Map(); // "media/p/abc.jpg" -> sha
let way = null;
let changed = () => {};
let person = "";
let started = false;

export const all = folder => [...records].filter(([path]) => path.startsWith(`data/${folder}/`) && path.endsWith(".json"))
  .map(([path, { data }]) => ({ ...data, id: path.slice(path.lastIndexOf("/") + 1, -5) }));
export const file = name => records.get("data/" + name)?.data;
export const has = path => media.has(path);
export const mediaBlobSha = path => media.get(path) ?? (/^repo\/docs\/creative-benchmarks\/[A-Za-z0-9_-]+\.md$/.test(path) ? records.get(path)?.sha : undefined);
export const recordSha = path => records.get("data/" + path)?.sha;
export const mode = () => way?.name;

/* ---------- the guides of the repository that the page shows: kept as "repo/" and their place. The same words stand in records.mjs ---------- */
const isGuide = path => /^docs\/creative-benchmarks\/[A-Za-z0-9_-]+\.md$/.test(path) || /^(AGENTS|README)\.md$|^channels\/[^/]+\/(README|how-it-is-made|style|voice)\.md$|^(common\/)?(rules|writing|docs)\/[^/]+\.md$/.test(path);
export const textAt = path => records.get("repo/" + path)?.data;
export const guidePaths = () => [...records.keys()].filter(path => path.startsWith("repo/")).map(path => path.slice(5));

/* ---------- what this browser keeps ---------- */
const box = () => globalThis.caches ? caches.open(KEEP).catch(() => null) : Promise.resolve(null);
const keptAt = name => "https://kept.invalid/" + name;
async function kept(name) {
  return (await (await box())?.match(keptAt(name)).catch(() => undefined));
}
async function keep(name, body) {
  await (await box())?.put(keptAt(name), new Response(body)).catch(() => {});
}
let keeping;
function keepAll() {
  clearTimeout(keeping);
  keeping = setTimeout(() => keep("records", JSON.stringify({ repo: way.repo, records: [...records], media: [...media], person })), 300);
}
const settings = () => { try { return JSON.parse(localStorage.getItem(SETTINGS)); } catch { return null; } };
export async function forgetKey() {
  try { localStorage.removeItem(SETTINGS); } catch { /* nothing was kept */ }
  await globalThis.caches?.delete(KEEP).catch(() => {});
  location.reload();
}

/* ---------- GitHub ---------- */
export class Problem extends Error {
  constructor(code) { super(code); this.code = code; }
}
const toBase64 = text => {
  let letters = "";
  for (const byte of new TextEncoder().encode(text)) letters += String.fromCharCode(byte);
  return btoa(letters);
};
const clean = text => text.replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/*$/, "").trim();

function github({ repo, key }) {
  const tags = new Map();
  async function call(path, { raw, ...options } = {}) {
    const headers = { Authorization: "Bearer " + key, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json" };
    const isRead = !options.method && !raw;
    if (isRead && tags.has(path)) headers["If-None-Match"] = tags.get(path).tag;
    const response = await fetch("https://api.github.com" + path, { ...options, headers, cache: "no-store" }).catch(() => { throw new Problem("offline"); });
    if (response.status === 304) return tags.get(path).body;
    if (response.status === 401) throw new Problem("bad key");
    if (response.status === 409 || response.status === 422) throw new Problem("moved");
    if (response.status === 403 || response.status === 429) throw new Problem(response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after") ? "wait" : "no access");
    if (response.status === 404) throw new Problem("not found");
    if (!response.ok) throw new Problem("github");
    if (raw) return response;
    const body = await response.json();
    if (isRead && response.headers.get("etag")) tags.set(path, { tag: response.headers.get("etag"), body });
    return body;
  }
  const at = "/repos/" + repo.split("/").map(encodeURIComponent).join("/");
  return {
    name: "github", repo,
    async who() { return (await call("/user")).login; },
    async tree() {
      const files = new Map();
      const read = async (sha, folder, deep) => {
        const { tree, truncated } = await call(`${at}/git/trees/${sha}${deep ? "?recursive=1" : ""}`);
        if (truncated) throw new Problem("github");
        await Promise.all(tree.map(({ path, type, sha }) => {
          const whole = folder + path;
          if (type === "blob" && whole.startsWith(FOLDER + "/")) files.set(whole.slice(FOLDER.length + 1), sha);
          else if (type === "blob" && isGuide(whole)) files.set("repo/" + whole, sha);
          // Only the folders the page shows are asked for, never the whole repository.
          if (type === "tree" && !deep && (`${FOLDER}/`.startsWith(whole + "/") || /^((common\/)?(rules|writing|docs)|channels|docs\/creative-benchmarks)$/.test(whole))) return read(sha, whole + "/", whole === FOLDER || whole === "channels");
        }));
      };
      await read("HEAD", "");
      if (![...files.keys()].some(path => path.startsWith("data/"))) throw new Problem("not found");
      return files;
    },
    blob: sha => call(`${at}/git/blobs/${sha}`, { raw: true }),
    async put(path, text, sha, message) {
      const body = JSON.stringify({ message, content: toBase64(text), ...sha && { sha } });
      return (await call(`${at}/contents/${(path.startsWith("repo/") ? path.slice(5) : FOLDER + "/" + path).split("/").map(encodeURIComponent).join("/")}`, { method: "PUT", body })).content.sha;
    },
  };
}

/* ---------- the small server on your own computer ---------- */
function local() {
  const call = async (path, options) => {
    const response = await fetch(path, { cache: "no-store", ...options }).catch(() => { throw new Problem("offline"); });
    if (response.status === 409) throw new Problem("moved");
    if (!response.ok) throw new Problem("github");
    return response;
  };
  return {
    name: "local", repo: "local", direct: true,
    who: async () => (await (await call("/api/who")).json()).name,
    tree: async () => new Map(Object.entries(await (await call("/api/tree")).json())),
    blob: sha => call("/api/blob/" + sha),
    put: async (path, text, sha, message) => (await (await call("/api/put", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, text, sha, message }) })).json()).sha,
  };
}

/* ---------- a copy that only shows things ---------- */
const isCopy = Boolean(document.querySelector('meta[name="read-only-copy"]'));
function copy() {
  let all;
  const get = async path => (await fetch(path).catch(() => { throw new Problem("offline"); })).json();
  return {
    name: "copy", repo: "copy", direct: true,
    who: async () => "",
    tree: async () => {
      const [found, pictures] = await Promise.all([get("all.json"), get("media.json")]);
      all = found;
      return new Map([["all.json", "all"], ...Object.entries(all).map(([path, one]) => [path, one.sha]), ...pictures.map(path => [path, "copy"])]);
    },
    blob: async () => ({ json: async () => all }),
    put: async () => { throw new Problem("copy"); },
  };
}

/* ---------- starting: what is kept here shows first ---------- */
const readRecord = (path, text) => path.endsWith(".json") ? JSON.parse(text) : text;
const isRecord = path => path.startsWith("data/") || path.startsWith("repo/");

async function choose() {
  if (isCopy) return copy();
  if (["localhost", "127.0.0.1"].includes(location.hostname)) return local();
  const saved = settings();
  return saved?.key ? github(saved) : null;
}

// Says "key" when a key is needed first. onChange is called each time something newer arrives.
export async function start(onChange) {
  changed = onChange;
  way = await choose();
  if (!way) return "key";
  const old = await kept("records").then(response => response?.json()).catch(() => null);
  if (old?.repo === way.repo) {
    for (const [path, one] of old.records) records.set(path, one);
    media = new Map(old.media);
    person = old.person ?? "";
    started = true;
    setTimeout(() => refresh().catch(() => {}), 0);
  } else {
    await refresh();
  }
  if (isCopy) return "ready";
  setInterval(() => document.hidden || refresh().catch(() => {}), 60000);
  document.addEventListener("visibilitychange", () => document.hidden || refresh().catch(() => {}));
  return "ready";
}

let refreshing;
export const refresh = () => refreshing ??= bringUpToDate().finally(() => { refreshing = null; });

// Asks for the list of files, then only for the ones that changed. The first time, one file brings them all.
async function bringUpToDate() {
  const files = await way.tree();
  person ||= await way.who().catch(() => "");
  const mine = new Map(writing);
  media = new Map([...files].filter(([path]) => path.startsWith("media/")));
  if (!records.size && files.has("all.json")) {
    for (const [path, one] of Object.entries(await (await way.blob(files.get("all.json"))).json())) if (files.has(path)) records.set(path, one);
  }
  const wanted = [...files].filter(([path, sha]) => isRecord(path) && records.get(path)?.sha !== sha);
  let isNew = wanted.length > 0 || !started;
  const next = async () => {
    for (let one; one = wanted.pop();) {
      const [path, sha] = one;
      const text = await (await way.blob(sha)).text();
      if (mine.has(path) || writing.has(path) || wroteAt.get(path) > Date.now() - 20000) continue; // saved here a moment ago
      try { records.set(path, { sha, data: readRecord(path, text) }); lastSaved.delete(path); } catch { broken.add(path); }
    }
  };
  await Promise.all(Array.from({ length: 8 }, next));
  for (const path of records.keys()) {
    if (!files.has(path) && !(wroteAt.get(path) > Date.now() - 20000) && !writing.has(path)) isNew = records.delete(path);
  }
  started = true;
  if (isNew) {
    keepAll();
    changed();
  }
}
export const broken = new Set(); // files that are not JSON any more

/* ---------- saving one record ---------- */
const writing = new Map();
const wroteAt = new Map();
let line = Promise.resolve(); // one save at a time
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// changes holds only the changed fields, so another person's change to the rest stays.
// Says { overwrote: true } when somebody changed the same field meanwhile. The newest wins and theirs stays in the history.
export function save(folder, id, changes) {
  const path = `data/${folder}/${id}.json`;
  const before = records.get(path)?.data;
  const time = { updated: new Date().toISOString(), by: settings()?.name || person || "page" };
  const shown = { ...before, ...changes, ...time };
  const sha = records.get(path)?.sha;
  records.set(path, { sha, data: shown });
  writing.set(path, (writing.get(path) ?? 0) + 1);
  const saved = line.then(() => write(path, before, changes, time, !before));
  line = saved.catch(() => {});
  return saved.catch(problem => {
    if (before) records.set(path, { sha: records.get(path)?.sha ?? sha, data: before });
    else records.delete(path);
    throw problem;
  }).finally(() => {
    const left = writing.get(path) - 1;
    if (left) writing.set(path, left);
    else writing.delete(path);
  });
}

async function write(path, before, changes, time, isNew) {
  let overwrote = false;
  for (let turn = 0; turn < 6; turn++) {
    const now = records.get(path);
    const data = { ...now?.data, ...changes, ...time };
    try {
      const sha = await way.put(path, JSON.stringify(data, null, 1) + "\n", now?.sha, `${isNew ? "add" : "change"} ${path.slice(5, -5)}`);
      records.set(path, { sha, data });
      wroteAt.set(path, Date.now());
      keepAll();
      return { overwrote };
    } catch (problem) {
      if (problem.code !== "moved") throw problem;
      await new Promise(done => setTimeout(done, 300 * turn + Math.random() * 300));
      const sha = (await way.tree()).get(path);
      if (sha && sha !== now?.sha) {
        const theirs = readRecord(path, await (await way.blob(sha)).text());
        overwrote ||= Object.keys(changes).some(field => !same(theirs[field], before?.[field]) && !same(theirs[field], changes[field]));
        records.set(path, { sha, data: theirs });
      }
    }
  }
  throw new Problem("moved");
}

// The public dashboard does not infer approval from playback. Use the actual repository owner's GitHub identity,
// and record the new status only after the private write succeeds. Read-only tokens never mutate local state.
export function saveOwnerReview(id, create) {
  const task = line.then(async () => {
    if (way?.name !== "github") throw new Problem("review owner");
    const login = await way.who();
    if (!login || login.toLowerCase() !== way.repo.split("/")[0].toLowerCase()) throw new Problem("review owner");
    await refresh();
    const data = { ...create(login), by: login, updated: new Date().toISOString() };
    const path = `data/updates/${id}.json`;
    const sha = await way.put(path, JSON.stringify(data, null, 1) + "\n", undefined, "Owner review of exact video version");
    records.set(path, { sha, data });
    wroteAt.set(path, Date.now());
    keepAll();
  });
  line = task.catch(() => {});
  return task;
}

// Queue a production order against the exact picked idea, using its current blob SHA.
export function saveOwnerOrder(id, create) {
  const task = line.then(async () => {
    if (way?.name !== "github") throw new Problem("review owner");
    const login = await way.who();
    if (!login || login.toLowerCase() !== way.repo.split("/")[0].toLowerCase()) throw new Problem("review owner");
    await refresh();
    const path = `data/ideas/${id}.json`;
    const current = records.get(path);
    if (!current?.sha) throw new Problem("changed order");
    const data = { ...current.data, ...create(login, current.data), by: login, updated: new Date().toISOString() };
    const sha = await way.put(path, JSON.stringify(data, null, 1) + "\n", current.sha, "Queue owner production order");
    records.set(path, { sha, data });
    wroteAt.set(path, Date.now());
    keepAll();
  });
  line = task.catch(() => {});
  return task;
}

// Changes the text of a guide. edit gets the newest text and says the new one, or null when its place is gone.
export function saveFile(guide, edit, message) {
  const path = "repo/" + guide;
  const before = records.get(path);
  const text = edit(before?.data ?? "");
  if (text === null) return Promise.reject(new Problem("changed"));
  records.set(path, { ...before, data: text });
  writing.set(path, (writing.get(path) ?? 0) + 1);
  const saved = line.then(async () => {
    let now = before;
    if (lastSaved.has(path)) now = lastSaved.get(path);
    for (let turn = 0; turn < 6; turn++) {
      const next = edit(now.data);
      if (next === null) {
        records.set(path, now);
        throw new Problem("changed");
      }
      try {
        const sha = await way.put(path, next, now.sha, message);
        records.set(path, { sha, data: next });
        lastSaved.set(path, { sha, data: next });
        wroteAt.set(path, Date.now());
        return keepAll();
      } catch (problem) {
        if (problem.code !== "moved") {
          records.set(path, now);
          throw problem;
        }
        await new Promise(done => setTimeout(done, 300 * turn + Math.random() * 300));
        const sha = (await way.tree()).get(path);
        if (!sha) throw new Problem("changed");
        now = { sha, data: await (await way.blob(sha)).text() };
      }
    }
    records.set(path, now);
    throw new Problem("moved");
  });
  line = saved.catch(() => {});
  return saved.finally(() => {
    const left = writing.get(path) - 1;
    if (left) writing.set(path, left);
    else writing.delete(path);
  });
}
const lastSaved = new Map(); // what a guide held after the last save here, for two quick changes in a row

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => (byte % 36).toString(36)).join("");

/* ---------- pictures and videos: fetched when they are needed, then kept in this browser ---------- */
const addresses = new Map();
const TYPES = { jpg: "image/jpeg", png: "image/png", mp4: "video/mp4" };
const addressOf = path => isCopy ? path.replace("media/", "") : path; // the copy keeps its pictures beside the page
export const readyUrl = path => way?.direct ? path && addressOf(path) : addresses.get(path);

export async function blobOf(path) {
  if (way.direct) return (await fetch(addressOf(path)).then(response => response.ok ? response : Promise.reject(new Problem("not found")))).blob();
  const sha = media.get(path);
  if (!sha) throw new Problem("not found");
  const old = await kept("media/" + sha);
  const data = await (old ?? await way.blob(sha)).arrayBuffer();
  if (!old) keep("media/" + sha, data.slice(0));
  return new Blob([data], { type: TYPES[path.split(".").pop()] ?? "application/octet-stream" });
}
const loading = new Map();
export function urlOf(path) {
  const ready = readyUrl(path);
  if (ready) return Promise.resolve(ready);
  if (!loading.has(path)) loading.set(path, blobOf(path).then(blob => {
    addresses.set(path, URL.createObjectURL(blob));
    return addresses.get(path);
  }).finally(() => loading.delete(path)));
  return loading.get(path);
}

/* ---------- the key ---------- */
export async function useKey(repo, key, name = "") {
  const saved = { repo: clean(repo), key: key.trim(), name: name.trim() };
  if (!/^[\w.-]+\/[\w.-]+$/.test(saved.repo)) throw new Problem("repo name");
  const found = github(saved);
  await found.tree();
  localStorage.setItem(SETTINGS, JSON.stringify(saved));
  location.reload();
}

// Authenticated owner-only compare-and-swap; no optimistic change and no production-field writes.
export function saveOwnerWorkAction(folder,id,create,kind) {
  const task=line.then(async()=>{
    if(way?.name!=="github"||!["ideas","batches"].includes(folder)||!["plot","policy"].includes(kind)||(kind==="plot"&&folder!=="ideas"))throw new Problem("review owner");
    const login=await way.who();
    if(!login||login.toLowerCase()!==way.repo.split("/")[0].toLowerCase())throw new Problem("review owner");
    await refresh();
    const path=`data/${folder}/${id}.json`,current=records.get(path);
    if(!current?.sha)throw new Problem("changed review");
    const changes=await create(login,current.data,current.sha);
    const allow=kind==="plot"?["plotDecisions"]:folder==="ideas"?["reviewPolicy"]:["reviewPolicies"];
    if(!changes||Object.keys(changes).length!==1||!allow.includes(Object.keys(changes)[0]))throw new Problem("changed review");
    const data={...current.data,...changes,by:login,updated:new Date().toISOString()};
    const sha=await way.put(path,JSON.stringify(data,null,1)+"\n",current.sha,kind==="plot"?"Owner review of exact plot only":"Owner intermediate review policy");
    records.set(path,{sha,data});wroteAt.set(path,Date.now());keepAll();
  });
  line=task.catch(()=>{});return task;
}
