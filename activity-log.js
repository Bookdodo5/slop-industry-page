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
    return [{ at, agent, status, work, next }];
  }).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
}

