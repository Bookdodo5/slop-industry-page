// The fixed texts from the old pages, word for word. They are data/guides/*.html.
import { button, el, icon } from "./helpers.js";
import { heading } from "./notes.js";
import { openSheet } from "./sheet.js";
import { sharedDocs } from "./docs.js";
import { openDoc } from "./workshop.js";
import { library } from "./data.js";
import { file, forgetKey, mode } from "./store.js";

export const GUIDES = { "open-a-channel": "เปิดช่อง YouTube", "platform-rules": "กฎของ Instagram, Facebook, TikTok" };

// Only plain writing comes through. Anything else in the file shows as its words.
const ALLOWED = new Set(["P", "H2", "H3", "UL", "OL", "LI", "B", "STRONG", "EM", "I", "CODE", "PRE", "BR", "A", "SMALL", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "DL", "DT", "DD"]);
function plainCopy(node) {
  if (node.nodeType === 3) return node.data;
  if (node.nodeType !== 1 || ["SCRIPT", "STYLE"].includes(node.tagName)) return null;
  const inside = [...node.childNodes].map(plainCopy);
  if (!ALLOWED.has(node.tagName)) return inside;
  const address = node.tagName === "A" ? node.getAttribute("href") ?? "" : "";
  return el(node.tagName, address.startsWith("https://") ? { href: address, target: "_blank", rel: "noopener noreferrer" } : {}, inside);
}
export const guideContent = id => [...new DOMParser().parseFromString(file(`guides/${id}.html`) ?? "", "text/html").body.childNodes].map(plainCopy);

export const openGuide = id => openSheet("guide/" + id, () => [el("h2", { className: "hand" }, GUIDES[id]), el("div", { className: "guide" }, guideContent(id))]);
export const guidesGroup = () => el("section", {}, heading("คู่มือ"),
  el("div", { className: "paper" }, sharedDocs().filter(doc => /order|token/i.test(doc.path)).map(doc => button([doc.title, icon("more")], () => openDoc(doc.path), "line-button")), Object.entries(GUIDES).map(([id, name]) => button([name, icon("more")], () => openGuide(id), "line-button")),
    library.pages.filter(([, address]) => address.startsWith("https://")).map(([name, address]) => el("a", { className: "line-button", href: address, target: "_blank", rel: "noopener noreferrer" }, name, icon("more")))),
  mode() === "github" && button("ลืมกุญแจในเครื่องนี้", forgetKey, "quiet"));
