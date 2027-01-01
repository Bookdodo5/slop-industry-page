// Latest project work: a compact human update on Home and the full private agent log in its own sheet.
import { el } from "./helpers.js";
import { textAt } from "./store.js";
import { openSheet } from "./sheet.js";
import { readWorkLog, humanUpdate } from "./activity-log.js";

const entriesNow = () => readWorkLog(textAt("docs/AI-WORK-LOG.md"));
const plain = words => words.replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
const date = one => el("time", { dateTime: one.at.replace(" ", "T") + ":00+07:00" }, one.at + " · BKK");
const activityRow = one => el("article", { className: "agent-activity-row" },
  el("div", { className: "agent-activity-meta" }, el("strong", {}, one.agent), el("span", { className: "agent-activity-status" }, one.status), date(one)),
  one.summary && el("p", { className: "agent-activity-human" }, plain(one.summary)),
  el("p", { className: "agent-activity-work" }, plain(one.work)),
  one.next && el("p", { className: "agent-activity-next" }, el("b", {}, "Next: "), plain(one.next)));

function fullLog() {
  const entries = entriesNow();
  return [el("h2", { className: "hand agent-log-title" }, "Agent log"),
    el("p", { className: "soft agent-log-caption" }, `Full shared work log · latest ${entries.length} tasks · not publication confirmations`),
    el("div", { className: "agent-log-list" }, entries.length ? entries.map(activityRow) : el("p", { className: "soft" }, "No dated work items available."))];
}

export function activityGroup() {
  const entries = entriesNow();
  const latest = entries[0];
  return el("section", { className: "agent-activity-brief paper", "aria-label": "Latest human update" },
    el("div", { className: "agent-brief-main" },
      el("span", { className: "agent-brief-label" }, "Latest update"),
      el("p", { className: "agent-brief-text" }, latest ? humanUpdate(latest) : "Shared work log not available yet.")),
    el("button", { type: "button", className: "agent-log-button", "aria-label": "Open full agent log", "data-key": "activity/log", onclick: () => openSheet("activity/log", fullLog) }, "Agent log", el("span", {}, ` (${entries.length})`)));
}
