import assert from "node:assert/strict";
import { auditProblems, releaseGate, shortlist } from "./qc-gate.js";
import { validAudit, validVideo } from "./qc-fixture.js";
const copy = () => structuredClone(validAudit);
assert.deepEqual(auditProblems(validAudit),[]);
assert.equal(releaseGate(validVideo,validAudit).ok,true);
assert.equal(releaseGate(validVideo,null).state,"pending");
for (const wrong of [{...validVideo,version:"c".repeat(64)},{...validVideo,preview:"https://chatgpt.com/library?file_id=changed"},{...validVideo,number:2},{...validVideo,channel:"other"}]) assert.equal(releaseGate(wrong,validAudit).ok,false);
for (const change of [a=>a.shots.pop(), a=>a.shots[1].startMs++, a=>a.shots[0].camera="same style", a=>a.shots[0].samples=[], a=>a.independentQc.reviewer=a.producer, a=>a.independentQc.masterSha256="c".repeat(64), a=>a.comparison.evidence="looks good", a=>a.comparison.references=[], a=>delete a.independentQc.inspection, a=>a.independentQc.inspection.shots=["s1"], a=>a.independentQc.inspection.producerVerdictVisible=true]) { const a=copy();change(a);assert(auditProblems(a).length>0);assert.equal(releaseGate(validVideo,a).ok,false); }
const exposed=copy();exposed.independentQc.inspection.producerVerdictVisible=true;exposed.independentQc.inspection.exposureReason="Producer notes were already visible in the shared handoff before review";assert.equal(releaseGate(validVideo,exposed).ok,true);
const fail=copy();fail.independentQc.status="fail";assert.equal(releaseGate(validVideo,fail).state,"failed");const pending=copy();pending.independentQc.status="pending";assert.equal(releaseGate(validVideo,pending).state,"pending");const checks=copy();checks.independentQc.checks.storySpecific=false;assert.equal(releaseGate(validVideo,checks).ok,false);
const same=copy();same.shots[1].samples=[{atMs:1300,hash:same.shots[0].samples[0].hash},{atMs:2300,hash:same.shots[0].samples[1].hash}];assert.equal(shortlist(same.shots)[0].kind,"exact");assert(auditProblems(same).some(p=>p.includes("unresolved visual shortlist")));
const justified={id:"g1",kind:"exact",scope:"camera",members:["s1","s2"],resolution:"justified",whatReused:"Identical comparison camera and source rig framing",storyNeed:"Same framing explicitly lets the viewer compare ballot and appointment outcomes side by side",whatChanged:"Props and narration differ; the intentionally matched camera is retained for comparison",evidence:"Fixture independent paired comparison notes with specific cause-effect explanation"};
same.comparison.groups=[justified];assert.equal(releaseGate(validVideo,same).ok,true);same.comparison.groups[0].storyNeed="save tokens";assert.equal(releaseGate(validVideo,same).ok,false);same.comparison.groups[0]={...justified,resolution:"replaced"};assert.equal(releaseGate(validVideo,same).ok,false);
const near=copy();near.shots[1].samples=[{atMs:1300,hash:"0000000000000001"},{atMs:2300,hash:"000000000000000e"}];assert.equal(shortlist(near.shots)[0].kind,"near");assert.equal(releaseGate(validVideo,near).ok,false);
const recipe=copy();recipe.shots[1].action=recipe.shots[0].action;recipe.shots[1].camera=recipe.shots[0].camera;assert(shortlist(recipe.shots).length);assert.equal(releaseGate(validVideo,recipe).ok,false);
const media=copy();media.preview="media/v/fixture.mp4";media.previewGitBlob="d".repeat(40);const mv={...validVideo,preview:media.preview};assert.equal(releaseGate(mv,media,()=>media.previewGitBlob).ok,true);assert.equal(releaseGate(mv,media,()=>"e".repeat(40)).ok,false);assert.equal(releaseGate(mv,media).ok,false);
assert.equal(releaseGate({...validVideo,step:"Approved"},null).state,"not-ready");
console.log("QC gate tests passed (valid, missing/mismatch, timeline, independence, exact/near reuse, concrete rationale and mutable preview)");
