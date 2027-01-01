// The first screen in a new browser: which private repository, and your own key to it. The key stays in this browser.
import { button, el } from "./helpers.js";
import { useKey } from "./store.js";

const PROBLEMS = {
  "repo name": "ชื่อ repository ต้องเป็นแบบ เจ้าของ/ชื่อ",
  "bad key": "กุญแจไม่ถูกหรือหมดอายุ ลองก๊อปใหม่อีกที",
  "not found": "กุญแจนี้มองไม่เห็น repository ตรวจชื่อ และตรวจว่าเลือก repository นี้ตอนสร้างกุญแจ",
  "no access": "กุญแจนี้ยังไม่มีสิทธิ์ เปิด Contents แบบ Read and write",
  offline: "ไม่มีเน็ต", wait: "GitHub ให้รอสักพักแล้วลองใหม่",
};
const STEPS = [
  "เข้า github.com ด้วยบัญชีของคุณเอง",
  "ไปที่ Settings > Developer settings > Personal access tokens > Fine-grained tokens แล้วกด Generate new token",
  "ตั้งชื่ออะไรก็ได้ และเลือกวันหมดอายุ เช่น 90 วัน",
  "ช่อง Resource owner เลือกเจ้าของ repository",
  "Repository access เลือก Only select repositories แล้วเลือก repository นี้อันเดียว",
  "Permissions > Repository permissions > Contents เลือก Read and write อย่างอื่นไม่ต้องเปิด",
  "กด Generate token ก๊อปกุญแจมาวางข้างบน",
];

export function keyScreen(words = "") {
  const repo = el("input", { id: "key-repo", placeholder: "เจ้าของ/ชื่อ", autocomplete: "off", autocapitalize: "off", spellcheck: false });
  const key = el("input", { id: "key-key", type: "password", placeholder: "github_pat_...", autocomplete: "off" });
  const problem = el("p", { className: "problem", role: "alert" }, words);
  const open = button("เปิด", async () => {
    open.disabled = true;
    problem.textContent = "";
    try {
      await useKey(repo.value, key.value);
    } catch (found) {
      problem.textContent = PROBLEMS[found.code] ?? "เปิดไม่ได้ ลองใหม่อีกที";
      open.disabled = false;
    }
  });
  key.addEventListener("keydown", event => { if (event.key === "Enter") open.click(); });
  return el("section", { className: "key-screen" },
    el("h1", {}, "ใส่กุญแจของคุณ"),
    el("label", {}, "Repository", repo), el("label", {}, "กุญแจ", key), problem, open,
    el("p", {}, "กุญแจเก็บไว้ในเบราว์เซอร์นี้เท่านั้น อย่าส่งกุญแจให้ใคร และอย่าวางในแชต"),
    el("details", {}, el("summary", {}, "วิธีสร้างกุญแจ"), el("ol", {}, STEPS.map(step => el("li", {}, step)))));
}
