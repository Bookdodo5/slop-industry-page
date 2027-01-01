// Latest project work, not only video production. Read the canonical private work log through the existing store.
import { el } from "./helpers.js";
import { heading } from "./notes.js";
import { textAt } from "./store.js";

import { readWorkLog } from "./activity-log.js";

// Plain text keeps log evidence safe; inline Markdown punctuation isn't needed for scanning.
const plain = words => words.replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
const activityRow = (one, latest = false) => el("article", { className: "agent-activity-row" + (latest ? " latest" : "") },
  el("div", { className: "agent-activity-meta" },
    el("strong", {}, one.agent), el("span", { className: "agent-activity-status" }, one.status),
    el("time", { dateTime: one.at.replace(" ", "T") + ":00+07:00" }, one.at + " · BKK")),
  el("p", { className: "agent-activity-work" }, plain(one.work)),
  one.next && el("p", { className: "agent-activity-next" }, el("b", {}, "Next: "), plain(one.next)));

export function activityGroup() {
  const log = textAt("docs/AI-WORK-LOG.md");
  const entries = readWorkLog(log);
  return el("section", { className: "agent-activity", "aria-label": "Latest work from all agents" },
    heading("Latest activity · All agents", entries.length),
    el("div", { className: "paper" }, entries.length ? [
      activityRow(entries[0], true),
      entries.length > 1 && el("details", { className: "agent-activity-history" },
        el("summary", {}, `Previous ${entries.length - 1} task${entries.length > 2 ? "s" : ""}`),
        entries.slice(1).map(entry => activityRow(entry))),
    ] : el("p", { className: "agent-activity-message soft" }, log === undefined ? "The private work log has not loaded yet." : "No dated work items in the shared log.")),
    el("p", { className: "agent-activity-source" }, "Shared AI work log · task updates, not publication confirmations"));
}
