// The first screen in a new browser: which private repository, and your own key to it. The key stays in this browser.
import { button, el } from "./helpers.js";
import { useKey } from "./store.js";

const PROBLEMS = {
  "repo name": "ชื่อ repository ต้องเป็นแบบ เจ้าของ/ชื่อ",
  "bad key": "กุญแจไม่ถูกหรือหมดอายุ ลองก๊อปใหม่อีกที",
  "not found": "กุญแจนี้มองไม่เห็น repository นี้ ต้องเป็นอันส่วนตัวที่เก็บข้อมูล ไม่ใช่อันที่ลงท้ายด้วย -page และต้องเลือกอันเดียวกันตอนสร้างกุญแจ",
  "no access": "กุญแจนี้ยังไม่มีสิทธิ์ เปิด Contents แบบ Read and write",
  offline: "ไม่มีเน็ต", wait: "GitHub ให้รอสักพักแล้วลองใหม่",
};
const STEPS = [
  "เข้า github.com ด้วยบัญชีของคุณเอง",
  "ไปที่ Settings > Developer settings > Personal access tokens > Fine-grained tokens แล้วกด Generate new token",
  "ตั้งชื่ออะไรก็ได้ และเลือกวันหมดอายุ เช่น 90 วัน",
  "ช่อง Resource owner เลือกเจ้าของ repository ส่วนตัวที่เก็บข้อมูล",
  "Repository access เลือก Only select repositories แล้วเลือก repository ส่วนตัวที่เก็บข้อมูลอันเดียว ไม่ใช่อันที่ลงท้ายด้วย -page",
  "Permissions > Repository permissions > Contents เลือก Read and write อย่างอื่นไม่ต้องเปิด",
  "กด Generate token ก๊อปกุญแจมาวางข้างบน",
];

// On owner.github.io/name-page/ the data is most likely in owner/name, so that is filled in first.
function likelyRepo() {
  const owner = location.hostname.match(/^([\w-]+)\.github\.io$/)?.[1];
  const name = location.pathname.split("/")[1]?.replace(/-page$/, "");
  return owner && name ? `${owner}/${name}` : "";
}

export function keyScreen(words = "") {
  const repo = el("input", { id: "key-repo", name: "username", placeholder: "เจ้าของ/ชื่อ", autocomplete: "username", autocapitalize: "off", spellcheck: false, value: likelyRepo() });
  const key = el("input", { id: "key-key", name: "password", type: "password", placeholder: "github_pat_...", autocomplete: "current-password" });
  const person = el("input", { id: "key-name", placeholder: "เช่น Book", autocomplete: "off" });
  const problem = el("p", { className: "problem", role: "alert" }, words);
  const open = button("เปิด", async () => {
    open.disabled = true;
    problem.textContent = "";
    try {
      await useKey(repo.value, key.value, person.value);
    } catch (found) {
      problem.textContent = PROBLEMS[found.code] ?? "เปิดไม่ได้ ลองใหม่อีกที";
      open.disabled = false;
    }
  });
  open.type = "submit"; // a real form, so the browser can offer to keep the key in its own password list
  return el("form", { className: "key-screen", onsubmit: event => event.preventDefault() },
    el("h1", {}, "ใส่กุญแจของคุณ"),
    el("label", {}, "Repository ส่วนตัวที่เก็บข้อมูล", repo), el("label", {}, "กุญแจ", key), el("label", {}, "ชื่อคุณ (ไว้บอกว่าใครแก้)", person), problem, open,
    el("p", {}, "กุญแจเก็บไว้ในเบราว์เซอร์นี้เท่านั้น อย่าส่งกุญแจให้ใคร และอย่าวางในแชต"),
    el("details", {}, el("summary", {}, "วิธีสร้างกุญแจ"), el("ol", {}, STEPS.map(step => el("li", {}, step)))));
}
