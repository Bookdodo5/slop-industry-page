// Respect escaped table separators, require a dated five-column row, and keep only the latest ten.
export function readWorkLog(markdown) {
  if (typeof markdown !== "string") return [];
  const section = markdown.split(/^##\s+Latest 10 work items[^\r\n]*$/mi)[1];
  if (!section) return [];
  return section.split(/^##\s+/m)[0].split(/\r?\n/).flatMap(line => {
    if (!/^\s*\|/.test(line)) return [];
    const fields = line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(field => field.trim().replace(/\\\|/g, "|"));
    if (fields.length !== 5) return [];
    const [at, agent, status, work, next] = fields;
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(at) || !agent || !status || !work) return [];
    // Optional short owner-facing wording inside the existing five-column table.
    const parts = /^\*\*Human update:\*\*\s*(.*?)\s*\*\*Agent evidence:\*\*\s*(.+)$/i.exec(work);
    return [{ at, agent, status, work: parts?.[2] ?? work, next, summary: parts?.[1] ?? "" }];
  }).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
}

export function humanUpdate(entry) {
  const words = (entry.summary || entry.work).replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
  if (words.length <= 140) return words;
  const cut = words.slice(0, 137);
  const boundary = cut.lastIndexOf(" ");
  return (boundary > 80 ? cut.slice(0, boundary) : cut).trimEnd() + "…";
}
