// Simulates Chrome/Android "Translate this page" (Google Translate), which replaces every text node with
// <font><font>…</font></font>. Usage: node tests/e2e/translate.mjs [url]
import { chromium } from "playwright";
const URL_ = process.argv[2] || new URL("../../index.html", import.meta.url).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", e => errs.push(e.stack || e.message));
page.on("console", m => { if (m.type() === "error" && !m.text().includes("ERR_FAILED")) errs.push("console: " + m.text().slice(0, 2500)); });
await page.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
await page.goto(URL_); await page.waitForSelector("[data-w]");
await page.evaluate(() => {
  const tr = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const list = []; let n; while ((n = w.nextNode())) if (n.nodeValue.trim() && !n.parentElement.closest("font,script,style")) list.push(n);
    for (const t of list) {
      const f1 = document.createElement("font"), f2 = document.createElement("font");
      f1.style.verticalAlign = f2.style.verticalAlign = "inherit"; f2.textContent = "[tr]" + t.nodeValue; f1.appendChild(f2);
      t.parentNode.replaceChild(f1, t);
    }
  };
  tr(document.body);
  new MutationObserver(() => setTimeout(() => tr(document.body), 0)).observe(document.body, { childList: true, subtree: true, characterData: true });
});
const len = () => page.evaluate(() => document.getElementById("root").innerText.trim().length);
let seq = [];
async function step(desc, fn) {
  seq.push(desc); await fn(); await page.waitForTimeout(120);
  const l = await len();
  if (l < 200 || errs.length) {
    console.log(`BLANK after: ${seq.join(" -> ")}\n  root text length=${l}\n  ` + errs.join("\n  ").slice(0, 6000));
    await page.screenshot({ path: "/tmp/pw/translate-blank.png" });
    await browser.close(); process.exit(1);
  }
}
const chips = () => page.locator("main .grid.grid-cols-2 button");
for (const lang of ["日本語", "한국어", "日/韓"]) {
  await step(`lang ${lang}`, () => page.locator('[role="tablist"] button', { hasText: lang }).click());
  for (let w = 4; w <= 40; w++) await step(`chip ${w}`, () => page.locator(`[data-w="${w}"]`).click());
  for (let w = 40; w >= 4; w--) await step(`chip ${w}`, () => page.locator(`[data-w="${w}"]`).click());
  for (const w of [5, 8, 12, 16, 18, 24, 30, 32, 37, 40]) {
    await step(`chip ${w}`, () => page.locator(`[data-w="${w}"]`).click());
    const n = await chips().count();
    for (let i = 0; i < n; i++) await step(`symptom #${i}`, () => chips().nth(i).click());
    await step(`next arrow`, async () => { const b = page.locator('[aria-label="next week"]'); if (!(await b.isDisabled())) await b.click(); });
    for (const t of ["baby", "body", "wife", "papa", "exercise"]) {
      await step(`open tile ${t}`, () => page.locator(`[data-tile="${t}"]`).click({ timeout: 3000 }));
      if (t === "wife" || t === "papa") await step(`tick first ${t} checkbox`, () => page.locator('[role="dialog"] li button').first().click({ timeout: 3000 }));
      await step(`close tile ${t}`, () => page.locator('[aria-label="close detail"]').click({ timeout: 3000 }));
    }
    await step(`open wife then change week`, () => page.locator('[data-tile="wife"]').click({ timeout: 3000 }));
    await step(`escape`, () => page.keyboard.press("Escape"));
  }
  await step(`SOS toggle`, () => page.locator("main > button").first().click());
  for (const i of [0, 1, 2, 1, 0]) await step(`period tab ${i}`, () => page.locator("header .grid button").nth(i).click());
}
console.log("no blank; steps:", seq.length); await browser.close();
