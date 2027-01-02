// Shared pure animation QC release gate. Same source in private CLI and public dashboard.
// A deterministic sample-hash shortlist is a review aid, never a quality score or approval.
const SHA256 = /^[a-f0-9]{64}$/;
const GIT_SHA = /^[a-f0-9]{40}$/;
const DHASH = /^[a-f0-9]{16}$/i;
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const utc = v => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) && Number.isFinite(Date.parse(v));
const text = v => typeof v === "string" && v.trim().length > 0 && !/^(?:n\/?a|none|tbd|todo|unknown|placeholder|pass|ok|done|fixed|same|no changes|see above)$/i.test(v.trim());
const concrete = v => text(v) && v.trim().length >= 12 && !/^(?:looks good|same animation|same style|reuse assets|for consistency|save tokens|save time|save cost|faster rendering|same template|token saving|time saving|no repetition|nothing repeated)[.! ]*$/i.test(v.trim());
const integer = Number.isSafeInteger;
const checkNames = ["timelineComplete", "sourceCompared", "reuseReviewed", "storySpecific", "decoded"];
const scopes = ["asset", "primitive", "motion", "camera", "whole-shot", "scene-template"];
export const qcIdValid = id => typeof id === "string" && ID.test(id) && !id.includes("..");
export const masterShaValid = value => typeof value === "string" && SHA256.test(value);
export function qcPreviewKind(path) {
  if (typeof path !== "string" || path !== path.trim()) return "";
  if (/^media\/[A-Za-z0-9._\/-]+\.mp4$/i.test(path) && !path.split("/").some(part => !part || part === "." || part === "..")) return "media";
  try { const u = new URL(path); if (u.protocol === "https:" && ["chatgpt.com", "chat.openai.com"].includes(u.hostname) && !u.username && !u.password && !u.port) return "library"; } catch { /* invalid */ }
  return "";
}
const hamming = (a, b) => { let v = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0; while (v) { v &= v - 1n; n++; } return n; };
// Conservative candidates from equally sampled shots: exact or every paired 64-bit dHash within six bits.
// The six-bit threshold is only a shortlist heuristic; no percentage of reusable animation is prohibited.
export function shortlist(shots) {
  const pairs = [];
  if (!Array.isArray(shots)) return pairs;
  for (let i = 0; i < shots.length; i++) for (let j = i + 1; j < shots.length; j++) {
    const a = shots[i], b = shots[j], x = a?.samples, y = b?.samples;
    const comparable = Array.isArray(x) && Array.isArray(y) && x.length > 0 && x.length === y.length && [...x, ...y].every(s => DHASH.test(s?.hash));
    const distances = comparable ? x.map((s, k) => hamming(s.hash, y[k].hash)) : [];
    const action = one => String(one?.action ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const camera = one => String(one?.camera ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const sameRecipe = (a.motionKey && a.cameraKey && a.motionKey === b.motionKey && a.cameraKey === b.cameraKey) || (action(a) && camera(a) && action(a) === action(b) && camera(a) === camera(b));
    if (sameRecipe || (distances.length && distances.every(d => d <= 6))) pairs.push({ a: a.id, b: b.id, kind: distances.length && distances.every(d => d === 0) ? "exact" : "near" });
  }
  return pairs;
}

export function auditProblems(audit) {
  const errors = [];
  const need = (condition, description) => { if (!condition) errors.push(description); };
  if (!audit || typeof audit !== "object" || Array.isArray(audit)) return ["audit object missing"];
  need(audit.schema === 1, "unsupported audit schema");
  need(text(audit.by) && utc(audit.updated), "signed audit and UTC update required");
  need(qcIdValid(audit.batch) && integer(audit.episode) && audit.episode > 0 && text(audit.channel), "batch, episode and channel required");
  need(masterShaValid(audit.masterSha256) && text(audit.masterRef), "exact master SHA-256 and artifact reference required");
  const kind = qcPreviewKind(audit.preview);
  need(Boolean(kind) && masterShaValid(audit.previewSha256), "exact private preview and SHA-256 required");
  if (kind === "media") need(GIT_SHA.test(audit.previewGitBlob ?? ""), "repository preview Git blob SHA required");
  need(integer(audit.durationMs) && audit.durationMs > 0, "positive final-master duration in ms required");
  need(text(audit.producer), "producer identity required");
  const shots = Array.isArray(audit.shots) ? audit.shots : [];
  need(shots.length > 0, "all final visual cuts required");
  const shotIds = new Set();
  let end = 0;
  for (const shot of shots) {
    if (!shot || typeof shot !== "object") { errors.push("malformed shot"); continue; }
    const id = String(shot.id ?? "?");
    need(qcIdValid(shot.id) && !shotIds.has(shot.id), `shot ${id}: unique shot ID required`);
    shotIds.add(shot.id);
    need(integer(shot.startMs) && integer(shot.endMs) && shot.startMs === end && shot.endMs > shot.startMs, `shot ${id}: cuts must cover final timeline with no gaps/overlaps`);
    end = shot.endMs;
    need(concrete(shot.action) && concrete(shot.camera) && text(shot.evidence), `shot ${id}: concrete action, camera and evidence required`);
    const samples = Array.isArray(shot.samples) ? shot.samples : [];
    need(samples.length >= (shot.endMs - shot.startMs > 100 ? 2 : 1), `shot ${id}: sampled visual fingerprints required`);
    let previous = -1;
    for (const sample of samples) {
      need(integer(sample?.atMs) && sample.atMs >= shot.startMs && sample.atMs < shot.endMs && sample.atMs > previous && DHASH.test(sample?.hash ?? ""), `shot ${id}: invalid or duplicate sample timestamp/hash`);
      previous = sample?.atMs;
    }
  }
  need(end === audit.durationMs, "shot coverage must end at final-master duration");
  const comparison = audit.comparison ?? {};
  need(concrete(comparison.method) && concrete(comparison.evidence), "comparison method and concrete evidence required");
  need(Array.isArray(comparison.references) && Array.isArray(comparison.groups), "reference and detected-group lists required");
  const refs = Array.isArray(comparison.references) ? comparison.references : [];
  const groups = Array.isArray(comparison.groups) ? comparison.groups : [];
  const refIds = new Set();
  // A new channel may have no prior comparable reference, but the independent comparison must explicitly say why.
  if (!refs.length) need(concrete(comparison.noReferenceReason), "no-reference comparison reason required");
  for (const ref of refs) {
    need(qcIdValid(ref?.id) && !refIds.has(ref?.id) && text(ref?.artifact) && concrete(ref?.evidence), "reference ID, actual artifact and comparison evidence required");
    refIds.add(ref?.id);
  }
  const groupIds = new Set();
  for (const group of groups) {
    const id = String(group?.id ?? "?");
    need(qcIdValid(group?.id) && !groupIds.has(group?.id), `group ${id}: unique ID required`);
    groupIds.add(group?.id);
    need(["exact", "near"].includes(group?.kind) && scopes.includes(group?.scope), `group ${id}: repeat kind and scope required`);
    const members = Array.isArray(group?.members) ? group.members : [];
    const known = member => typeof member === "string" && (shotIds.has(member) || (member.includes("#") && refIds.has(member.split("#", 1)[0]) && text(member.slice(member.indexOf("#") + 1))));
    need(members.length >= 2 && new Set(members).size === members.length && members.some(member => shotIds.has(member)) && members.every(known), `group ${id}: comparable local shot/reference members required`);
    need(["justified", "replaced"].includes(group?.resolution), `group ${id}: unresolved repeat`);
    need(concrete(group?.whatReused) && concrete(group?.storyNeed) && concrete(group?.whatChanged) && concrete(group?.evidence), `group ${id}: story-specific reason, reused element, actual change/replacement and evidence required`);
    if (text(group?.storyNeed) && /^(?:(?:to )?(?:save|reduce|avoid|lower|cut|minimi[sz]e) (?:tokens?|time|costs?|work|effort|rendering|compute)|(?:token|time|cost|effort|compute) (?:saving|efficiency))(?: only| primarily)?[.! ]*$/i.test(group.storyNeed.trim())) errors.push(`group ${id}: token/time savings alone are not a story reason`);
    need(group?.storyNeed !== group?.whatChanged && group?.storyNeed !== group?.whatReused && group?.evidence !== group?.storyNeed, `group ${id}: concrete distinct rationale and evidence required`);
  }
  // If a paired sample signature still looks duplicated in the final master, claiming it was replaced is not evidence.
  for (const pair of shortlist(shots)) if (!groups.some(g => g?.resolution === "justified" && Array.isArray(g.members) && g.members.includes(pair.a) && g.members.includes(pair.b))) errors.push(`unresolved visual shortlist ${pair.kind} pair ${pair.a}/${pair.b}`);
  const qc = audit.independentQc ?? {};
  need(text(qc.reviewer) && typeof audit.producer === "string" && qc.reviewer.trim().toLowerCase() !== audit.producer.trim().toLowerCase(), "independent reviewer must differ from producer");
  need(utc(qc.checkedAt) && ["pass", "fail", "pending"].includes(qc.status), "independent review date and status required");
  need(qc.masterSha256 === audit.masterSha256, "independent QC must bind the exact master SHA-256");
  need(checkNames.every(name => typeof qc.checks?.[name] === "boolean"), "all independent QC checklist answers required");
  need(concrete(qc.evidence) && qc.evidence !== comparison.evidence, "distinct independent playback/comparison observations required");
  const inspection = qc.inspection ?? {};
  const sameSet = (values, expected) => Array.isArray(values) && values.length === expected.size && new Set(values).size === expected.size && values.every(value => expected.has(value));
  need(sameSet(inspection.shots, shotIds) && sameSet(inspection.references, refIds), "independent review must identify every inspected final cut and comparison reference");
  need(concrete(inspection.assessment) && inspection.assessment !== comparison.evidence && inspection.assessment !== qc.evidence, "independent initial assessment and concrete observations required");
  need(typeof inspection.producerVerdictVisible === "boolean" && (!inspection.producerVerdictVisible || concrete(inspection.exposureReason)), "record whether producer verdict was visible and why if so");
  return [...new Set(errors)];
}

// Used only after replaying all status history. Historic Approved versions stay approved.
export function releaseGate(video, audit, mediaBlob = () => undefined) {
  if (video?.step !== "Ready") return { ok: false, state: "not-ready", reason: "Not Ready" };
  if (!qcIdValid(video.qcId) || !audit) return { ok: false, state: "pending", reason: "QC audit not attached" };
  const problems = auditProblems(audit);
  if (problems.length) return { ok: false, state: "failed", reason: problems[0], problems };
  const channel = typeof video.channel === "string" ? video.channel : video.channel?.n;
  if (audit.batch !== video.batch || audit.episode !== video.number || audit.channel !== channel || audit.masterSha256 !== video.version || audit.preview !== video.preview) return { ok: false, state: "failed", reason: "QC audit does not match exact clip version/preview" };
  if (qcPreviewKind(audit.preview) === "media" && mediaBlob(audit.preview) !== audit.previewGitBlob) return { ok: false, state: "failed", reason: "Private preview blob changed or is unverified" };
  if (audit.independentQc.status !== "pass") return { ok: false, state: audit.independentQc.status === "pending" ? "pending" : "failed", reason: "Independent QC has not passed" };
  if (!checkNames.every(name => audit.independentQc.checks[name] === true)) return { ok: false, state: "failed", reason: "Independent QC checklist not fully passed" };
  const creative = creativeRelease(video, audit, mediaBlob);
  if (!creative.ok) return creative;
  return { ok: true, state: "pass", audioUnverified: Boolean(creative.audioUnverified), reason: creative.required ? (creative.audioUnverified ? "Exact-version visual creative and reuse QC passed; audible playback unverified" : "Exact-version reuse and creative QC passed") : "Exact-version reuse QC passed" };
}

// Owner-selected redo scope. IDs and relative paths are policy identifiers,
// not public video data. All referenced files stay in the private repository.
const creativeScopes = {
  "getmai": ["getmai-20270102-week1-1","getmai-20270102-week1-2","getmai-20270102-week1-3","getmai-202701020146"],
  "fkptech": ["fkptech-202701020422","fkptech-202701020423","fkptech-202701020424"],
  "dirty69": ["dirty69-202701020442","dirty69-202701020513","dirty69-202701020516","dirty69-202701020517"],
  "potential": ["potential-20270102-1","potential-20270102-2","potential-20270102-3","potential-20270102-wide"]
};
export const creativeBenchmarks = {
  getmai: {id:"getmai-snow",path:"media/v/getmai-03-snow.mp4",gitBlob:"0286ad8947b97f20b50d76f3db7bef50e0df9d62",sources:{
    "channels/getmai/engine/v2-snow/filmB.py":"542845bf43d86791127ef6c6503348a6d6712401",
    "channels/getmai/engine/v2-snow/common.py":"42c476f337a6636462fcfb179c5471d8926b4916",
    "channels/getmai/engine/v2-snow/cB.json":"f1fe313aab01c6cfce9648451589819594c55577",
    "channels/getmai/engine/v2-snow/rend.py":"e180508b9a2cf6153f35d9225bc4ae8f82eb17e7"}},
  fkptech: {id:"fkptech-meat-grinder",path:"media/v/fkptech-02-meat-grinder.mp4",gitBlob:"d2cb6d8947953daeec86aa5aa39887605e8a03d0",sources:{
    "channels/fkptech/videos/source/fkptech-30dec/v2.py":"1ea00b577f25adf77d12bf55aca39ccb7f1dd643",
    "channels/fkptech/videos/source/fkptech-30dec/own.py":"61f3fa2dad54cd88ab204d1cc442112af4fb8256"}},
  dirty69: {id:"dirty69-cover-uncover",path:"media/v/dirty69-05-hoodie.mp4",gitBlob:"927e23b59677a13bf37727b5ed39a64a9325d4b7",sources:{
    "channels/dirty69/engine/n5/n5.py":"1bf996b84fb4bc126ee8bca802fcbc0882f51a36",
    "channels/dirty69/engine/n5/lines_n5.py":"15875db833620ab188ee9304eb300ee2fdb3f646",
    "channels/dirty69/engine/n5/sound5.py":"c64811bb26c4a5211ddfca458c4470ead002045d"}},
  potential: {id:"potential-angulimala",path:"media/v/potential-02-angulimala.mp4",gitBlob:"d5b72072fe050505ed1025c8c3516e0666431e52",sources:{
    "channels/potential/videos/source/potential-30dec/v2.js":"9d7dca70234a3e9d8bcc1c595d44993fc792b868",
    "channels/potential/videos/source/potential-30dec/mk.py":"6ff370222bc537efe9ee6aaf6083395d76d03d7c",
    "channels/potential/videos/source/potential-30dec/shot.mjs":"e99c9995bb541072279c39da7f9436bd1a21feae",
    "channels/potential/videos/source/potential-30dec/durs.json":"42482e8f5aaaed2336893dcd6d6ab3db6d5131a4",
    "channels/potential/videos/source/potential-30dec/lines.txt":"21078d9baaab480971f6a339a49cc498036f1bb8",
    "channels/potential/engine/world/more.js":"ac6378d90a194eb6b1fcd0d3f059a092040d71b5",
    "channels/potential/engine/world/world3d.js":"474bcd1496ea0c1300b62d0f26379905792f497e",
    "channels/potential/engine/world/moves.js":"157055d3d3c713604ae7cc8e3a173de65bb66cfb",
    "channels/potential/engine/world/cast.js":"608a1426159a65e3d2ec853689ceb3628a6f8411",
    "channels/potential/engine/world/stage.js":"2f7cd984cc56861d25007525fcffbe23f98ee368"}}
};
export const creativeScope = batch => Object.keys(creativeScopes).find(key => creativeScopes[key].includes(batch)) || "";
export const creativePackPath = path => typeof path==="string" && /^repo\/docs\/creative-benchmarks\/[A-Za-z0-9_-]+\.md$/.test(path);
export const creativeArtifactPath = path => creativePackPath(path) || qcPreviewKind(path)==="media" || (typeof path==="string" && /^media\/creative\/[A-Za-z0-9._-]+\.json$/i.test(path) && !path.includes(".."));
const artifact = (a, video=false) => a && creativeArtifactPath(a.path) && (!video || qcPreviewKind(a.path)==="media") && GIT_SHA.test(a.gitBlob??"") && masterShaValid(a.sha256);
const identity = (a,b) => a?.path===b?.path && a?.gitBlob===b?.gitBlob && a?.sha256===b?.sha256;
const uniqueText = values => values.every(concrete) && new Set(values.map(v=>v.trim().toLowerCase())).size===values.length;
const point = (value, duration) => integer(value) && value>=0 && value<duration;
const tenable = value => integer(value) && value>0;
const rubrics = ["hook","visualHierarchy","mutedComprehension","acting","lightingSpace","composition","pacing","environment"];
export const creativeDimensions = scope => [...rubrics,...(scope==="dirty69"?["scriptComedy"]:[])];
export function creativeProblems(audit, scope) {
  const c=audit?.creative, p=creativeBenchmarks[scope], errors=[], need=(ok,message)=>{if(!ok)errors.push(message);};
  if (!p || !c || typeof c!=="object" || Array.isArray(c)) return ["Creative benchmark audit missing"];
  need(c.schema===1 && c.scope===scope, "Creative audit schema/scope mismatch");
  const b=c.benchmark??{}, plan=c.plan, few=c.fewShot??{}, pilot=c.pilot??{}, final=c.final??{};
  need(b.id===p.id && artifact(b,true) && b.path===p.path && b.gitBlob===p.gitBlob && tenable(b.durationMs), "Exact selected benchmark artifact required");
  need(b.sources && Object.keys(p.sources).every(path=>b.sources[path]===p.sources[path]) && Object.keys(b.sources).length===Object.keys(p.sources).length,"Exact native benchmark source identities required");
  need(artifact(plan) && plan.path.endsWith(".json") && concrete(plan.summary),"Hashed benchmark-matched shot plan JSON required");
  need(artifact(few.pack) && (few.pack.path.endsWith(".json") || creativePackPath(few.pack.path)) && few.pack.path!==plan?.path, "Hashed source-rich few-shot pack required");
  const examples=Array.isArray(few.examples)?few.examples:[];
  need(examples.length>=3 && new Set(examples.map(x=>x?.startMs)).size>=3,"At least three distinct original benchmark shots required");
  for(const e of examples) need(point(e?.startMs,b.durationMs) && integer(e?.endMs) && e.endMs>e.startMs && e.endMs<=b.durationMs && Object.hasOwn(p.sources,e?.source??"") && concrete(e?.symbol) && uniqueText([e?.beat,e?.action,e?.why,e?.adaptation]),"Each few-shot example requires exact original time, native source/symbol and concrete beat/action/why/adaptation");
  const contrasts=Array.isArray(few.contrasts)?few.contrasts:[];
  need(contrasts.length>=1,"At least one actual failed Astra contrast required");
  for(const e of contrasts) need(artifact(e?.artifact,true) && e.artifact.path!==b.path && tenable(e?.durationMs) && point(e?.atMs,e.durationMs) && uniqueText([e?.failure,e?.adaptation]),"Failed Astra artifact hash, timestamp and concrete correction required");
  if(scope==="dirty69"){
    const jokes=Array.isArray(few.comedy)?few.comedy:[];
    need(jokes.length>=3 && new Set(jokes.map(j=>j?.locator)).size>=3,"Three distinct original script setup-turn-punchline examples required");
    for(const j of jokes)need(j?.source==="channels/dirty69/engine/n5/lines_n5.py" && concrete(j?.locator) && uniqueText([j?.setup,j?.turn,j?.punchline,j?.adaptation]),"Original script locator and concrete setup-turn-punchline adaptation required");
  }
  const dims=creativeDimensions(scope), producer=String(audit.producer??"").trim().toLowerCase();
  function reviewed(r,duration,label){
    need(text(r.reviewer) && String(r.reviewer).trim().toLowerCase()!==producer && utc(r.checkedAt) && r.status==="pass",label+" requires independent signed pass");
    need(identity(r.benchmark,b) && concrete(r.benchmarkComparison),label+" must identify the actual pinned benchmark preview inspected, not infer an original-master hash");
    need(concrete(r.assessment) && r.watchedMuted===true && r.phoneSize===true && r.benchmarkWatched===true && r.nativeSourceInspected===true && r.fewShotApplied===true,label+" requires actual benchmark/native source and muted phone review");
    const audio=r.audioEvidence??{};
    need(typeof audio.audiblePlaybackVerified==="boolean",label+" must distinguish audible review from objective checks");
    if(audio.audiblePlaybackVerified===true){
      need(r.watchedWithAudio===true && concrete(audio.method) && concrete(audio.observation) && point(audio.atMs,duration) && point(audio.benchmarkAtMs,b.durationMs) && !/^(?:ffprobe|decode|waveform|cue timing|objective timing)[.! ]*$/i.test(audio.method??""),label+" requires actual audible voice/SFX audition evidence");
    } else {
      need(r.watchedWithAudio===false && concrete(audio.accessLimitation) && concrete(audio.method) && audio.decoded===true && Number.isFinite(audio.peakDbfs) && audio.peakDbfs<=0 && integer(audio.clippedSamples) && audio.clippedSamples===0 && integer(audio.mixDurationMs) && Math.abs(audio.mixDurationMs-duration)<=150 && concrete(audio.cueAlignment) && point(audio.atMs,duration),label+" requires actual objective mix decode, peaks, clipping, duration and cue alignment with access limitation");
      need(typeof audio.voiceExpected==="boolean" && (label!=="Final"||audio.voiceExpected===true) && (audio.voiceExpected ? concrete(audio.spokenContent) && concrete(audio.voiceTiming) : concrete(audio.noVoiceReason)),label+" objective review must verify spoken content/timing, or explain no pilot voice");
      need(audio.subjectiveRequired!==true,label+" must hold for required subjective audition");
    }    need(typeof r.producerVerdictVisible==="boolean" && (!r.producerVerdictVisible||concrete(r.exposureReason)),label+" requires verdict visibility disclosure");
    need(dims.every(d=>r.checks?.[d]===true),label+" creative dimensions not fully passed");
    const evidence=Array.isArray(r.evidence)?r.evidence:[];
    need(dims.every(d=>evidence.some(e=>e?.dimension===d && point(e.atMs,duration) && point(e.benchmarkAtMs,b.durationMs) && uniqueText([e.observation,e.benchmarkObservation]))),label+" requires timestamped comparative observations for every dimension");
    need(new Set(evidence.map(e=>e?.observation)).size>=dims.length,label+" requires distinct observations, not copied checklist prose");
  }
  need(artifact(pilot.artifact,true) && pilot.artifact.path!==b.path && integer(pilot.durationMs) && pilot.durationMs>=6000 && pilot.durationMs<=10000,"Actual 6–10 second pilot artifact required");
  need(identity(pilot.plan,plan) && identity(pilot.fewShot,few.pack),"Pilot review must bind exact plan and few-shot pack");
  reviewed(pilot,pilot.durationMs,"Pilot");
  need(final.masterSha256===audit.masterSha256 && artifact(final.master,true) && final.master.sha256===audit.masterSha256 && final.durationMs===audit.durationMs,"Final creative review must bind actual exact master and duration");
  need(artifact(final.preview,true) && final.preview.path===audit.preview && final.preview.sha256===audit.previewSha256 && final.preview.gitBlob===audit.previewGitBlob,"Final creative review must bind exact private preview");
  need(identity(final.pilot,pilot.artifact) && identity(final.plan,plan) && identity(final.fewShot,few.pack) && Date.parse(final.checkedAt)>=Date.parse(pilot.checkedAt),"Final review must bind passed pilot, plan and few-shot version in order");
  need(final.master?.sha256!==b.sha256 && final.master?.sha256!==pilot.artifact?.sha256 && contrasts.every(x=>x?.artifact?.sha256!==final.master?.sha256),"Redo must not simply reuse the benchmark, pilot or failed master");
  reviewed(final,audit.durationMs,"Final");
  return [...new Set(errors)];
}
export function creativeArtifacts(audit) {
  const c=audit?.creative;
  if(!c)return [];
  return [c.benchmark,c.plan,c.fewShot?.pack,c.pilot?.artifact,c.final?.master,c.final?.preview,...(Array.isArray(c.fewShot?.contrasts)?c.fewShot.contrasts.map(e=>e?.artifact):[])].filter(Boolean);
}
function creativeRelease(video,audit,mediaBlob){
  const scope=creativeScope(video.batch)||audit.creative?.scope;
  if(!scope)return audit.creative ? {ok:false,state:"failed",reason:"Unrecognized creative benchmark scope"} : {ok:true,required:false};
  if(!audit.creative)return {ok:false,state:"pending",reason:"Creative benchmark QC pending"};
  if(audit.creative.pilot?.status==="fail"||audit.creative.final?.status==="fail")return {ok:false,state:"failed",reason:"Independent creative assessment failed"};
  if(audit.creative.pilot?.status==="pending"||audit.creative.final?.status==="pending")return {ok:false,state:"pending",reason:"Independent creative or audible review pending"};
  const errors=creativeProblems(audit,scope);
  if(errors.length)return {ok:false,state:"failed",reason:errors[0],problems:errors};
  for(const file of creativeArtifacts(audit)) if(mediaBlob(file.path)!==file.gitBlob)return {ok:false,state:"failed",reason:"Creative evidence artifact changed or unverified"};
  return {ok:true,required:true,audioUnverified:audit.creative.pilot.audioEvidence.audiblePlaybackVerified!==true||audit.creative.final.audioEvidence.audiblePlaybackVerified!==true};
}
