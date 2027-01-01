// Latest project work: a compact human update on Home and the full private agent log in its own sheet.
import { el, icon } from "./helpers.js";
import { textAt } from "./store.js";
import { openSheet } from "./sheet.js";
import { readWorkLog, humanUpdate } from "./activity-log.js";

const entriesNow = () => readWorkLog(textAt("docs/AI-WORK-LOG.md"));
const plain = words => words.replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
const date = one => el("time", { dateTime: one.at.replace(" ", "T") + ":00+07:00" }, one.at + " · BKK");
// Keep ten compact human summaries visible; tap an individual row to reveal its full evidence.
function activityRow(one) {
  const summary = el("summary", { className: "agent-log-summary" },
    el("span", { className: "agent-log-summary-words" },
      el("strong", { className: "agent-log-human" }, humanUpdate(one)),
      el("span", { className: "agent-log-meta" }, el("span", {}, one.agent), el("span", { className: "agent-log-status" }, one.status), date(one))),
    icon("more"));
  return el("details", { className: "agent-activity-row", name: "agent-log-entry" }, summary,
    el("div", { className: "agent-log-evidence" },
      one.summary && el("p", { className: "agent-activity-human" }, plain(one.summary)),
      el("p", { className: "agent-activity-work" }, el("b", {}, "Evidence: "), plain(one.work)),
      one.next && el("p", { className: "agent-activity-next" }, el("b", {}, "Next: "), plain(one.next))));
}

function fullLog() {
  const entries = entriesNow();
  const list = el("div", { className: "agent-log-list" }, entries.length ? entries.map(activityRow) : el("p", { className: "soft" }, "No dated work items available."));
  // Native grouped details is supported in current browsers. The toggle guard also handles older WebViews.
  list.addEventListener("toggle", event => {
    const row = event.target;
    if (row.matches?.("details.agent-activity-row") && row.open) for (const other of list.querySelectorAll("details[open]")) if (other !== row) other.open = false;
  }, true);
  return [el("h2", { className: "hand agent-log-title" }, "Agent log"),
    el("p", { className: "soft agent-log-caption" }, `${entries.length} recent tasks · tap a row for details`), list];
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
