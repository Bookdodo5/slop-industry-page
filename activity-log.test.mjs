import assert from "node:assert/strict";
import { readWorkLog, humanUpdate } from "./activity-log.js";
import { readFileSync } from "node:fs";

const header = "## Latest 10 work items (newest first)\n| Bangkok time | Agent | Status | Work / evidence | Next |\n|---|---|---|---|---|\n";
const row = (at, agent = "Claude", status = "In progress", work = "Saved a script", next = "Review") => `| ${at} | ${agent} | ${status} | ${work} | ${next} |`;
const body = [row("2027-01-02 03:01"), row("2027-01-02 03:03", "Dot", "Suggestion", "A \\| B"), row("2027-01-01 12:00", "Codex", "Complete", "Asset added"), row("bad date"), row("2027-01-02 03:02", "Person", "Review", "Only a review"), "## Other section", row("2027-01-09 01:00")].join("\r\n");
const entries = readWorkLog(header + body);
assert.equal(entries.length, 4);
assert.deepEqual(entries.map(x=>x.agent), ["Dot", "Person", "Claude", "Codex"]);
assert.equal(entries[0].status, "Suggestion");
assert.equal(entries[0].work, "A | B");
assert.equal(humanUpdate(entries[0]), "A | B");
const full = "Full evidence with private details that remain unchanged and are not in the human update.";
const formatted = readWorkLog(header + row("2027-01-02 05:00", "Dot", "Complete", `**Human update:** Ideas picked; video approved, not posted. **Agent evidence:** ${full}`, "Await posting approval"))[0];
assert.equal(humanUpdate(formatted), "Ideas picked; video approved, not posted.");
assert.equal(formatted.work, full);
assert.equal(formatted.next, "Await posting approval");
const long = humanUpdate({work: "A long evidence paragraph ".repeat(30)});
assert(long.length <= 140 && long.endsWith("…"));
assert.equal(readWorkLog(undefined).length, 0);
assert.equal(readWorkLog("## Other\n" + body).length, 0);
assert.equal(readWorkLog(header + Array.from({length: 15}, (_, i) => row(`2027-01-02 03:${String(i).padStart(2,"0")}`)).join("\n")).length, 10);
if (process.argv[2]) {
  const actual = readWorkLog(readFileSync(process.argv[2], "utf8"));
  assert.equal(actual.length, 10);
  console.log("Canonical log: 10 dated tasks; latest agent:", actual[0].agent);
}
console.log("Activity log tests passed");
