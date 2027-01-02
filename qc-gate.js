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
  return { ok: true, state: "pass", reason: "Exact-version reuse QC passed" };
}
