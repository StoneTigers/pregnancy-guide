// Usage: node tests/e2e/run.mjs [url]   (default: file:///home/user/app/dist/index.html)
// Drives the app on a mobile viewport and checks after every step that the page is not blank.
import { chromium } from "playwright";
const URL_ = process.argv[2] || new URL("../../index.html", import.meta.url).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + (e.stack || e.message)));
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("ERR_FAILED")) errors.push("console: " + m.text()); });
await page.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());

let fails = 0, steps = 0;
const log = [];
async function check(desc) {
  steps++;
  log.push(desc); if (steps % 100 === 0) console.log("step", steps, desc); if (log.length > 30) log.shift();
  const st = await page.evaluate(() => {
    const root = document.getElementById("root");
    const len = root ? root.innerText.trim().length : 0;
    // what is actually visible in the viewport (below the sticky header)?
    const hdr = document.querySelector("header");
    const hb = hdr ? hdr.getBoundingClientRect().bottom : 0;
    const main = document.querySelector("main");
    let visible = 0;
    if (main) for (const el of main.querySelectorAll("section,article,footer,button")) {
      const r = el.getBoundingClientRect();
      if (r.bottom > hb + 10 && r.top < innerHeight - 10 && r.height > 0) visible++;
    }
    return { len, visible, scrollY, docH: document.documentElement.scrollHeight, week: document.querySelector('[aria-selected="true"][data-w]')?.dataset.w };
  });
  const blank = st.len < 200 || st.visible === 0;
  if (blank || errors.length) {
    fails++;
    console.log(`\n*** BLANK/ERROR at step ${steps}: ${desc}`, JSON.stringify(st));
    console.log("last steps:\n  " + log.join("\n  "));
    console.log(errors.join("\n").slice(0, 4000));
    errors.length = 0;
    await page.screenshot({ path: `/tmp/pw/fail-${fails}.png` });
    if (st.len < 200) { await page.goto(URL_); await page.waitForSelector("[data-w]"); }
    if (fails > 8) { await browser.close(); process.exit(1); }
  }
  return st;
}
const settle = () => page.waitForTimeout(60);
async function clickWeek(w) {
  await page.locator(`[data-w="${w}"]`).click(); await settle(); await check(`click week chip ${w}`);
}
async function arrow(dir) {
  const b = page.locator(`[aria-label="${dir === 1 ? "next" : "prev"} week"]`);
  if (await b.isDisabled()) return; await b.click(); await settle(); await check(`arrow ${dir === 1 ? "›" : "‹"}`);
}
async function swipeHero(dir) {
  // dir=+1 next week (swipe left), -1 prev
  const hero = page.locator("main section").filter({ has: page.locator("svg text") }).first();
  const b = await hero.boundingBox();
  const y = b.y + b.height / 2, x0 = dir === 1 ? b.x + b.width - 30 : b.x + 30, x1 = dir === 1 ? b.x + 30 : b.x + b.width - 30;
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 5; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / 5, y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await settle(); await check(`swipe hero ${dir === 1 ? "left(next)" : "right(prev)"}`);
}
async function setLang(label) { await page.locator('[role="tablist"] button', { hasText: label }).click(); await settle(); await check(`lang ${label}`); }

await page.goto(URL_); await page.waitForSelector("[data-w]");
await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector("[data-w]");
await check("initial load");

for (const lang of ["日本語", "한국어", "日/韓"]) {
  await setLang(lang);
  for (let w = 4; w <= 40; w++) await clickWeek(w);
  for (let w = 40; w >= 4; w--) await clickWeek(w);
  for (let i = 0; i < 36; i++) await arrow(1);
  for (let i = 0; i < 36; i++) await arrow(-1);
  for (let i = 0; i < 36; i++) await swipeHero(1);
  for (let i = 0; i < 36; i++) await swipeHero(-1);
  for (const p of ["early", "mid", "late", "mid", "early", "late"]) {
    const idx = { early: 0, mid: 1, late: 2 }[p];
    await page.locator("header .grid button").nth(idx).click(); await settle(); await check(`period tab ${p}`);
  }
  // symptom open then change week, at each sample/non-sample week
  for (let w = 4; w <= 40; w++) {
    await clickWeek(w);
    const chips = page.locator("main .grid.grid-cols-2 button");
    const n = await chips.count();
    for (let i = 0; i < n; i++) {
      await chips.nth(i).click(); await page.waitForTimeout(80); await check(`open symptom chip #${i} at week ${w}`);
    }
    await chips.nth(0).click(); await settle(); await check(`toggle chip #0 at week ${w}`);
  }
  // scroll to bottom then change week via arrow / swipe-less
  for (let w = 4; w <= 40; w += 3) {
    await clickWeek(w);
    await page.locator("main .grid.grid-cols-2 button").first().click(); await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await settle();
    await check(`scrolled to bottom at week ${w}`);
    await arrow(1);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await settle();
    await clickWeek(Math.min(40, w + 5));
  }
  // summary tiles (B layout): open every tile's detail sheet, tick boxes inside, close; also change week while a sheet is open
  for (let w = 4; w <= 40; w++) {
    await clickWeek(w);
    const tiles = await page.locator("[data-tile]").evaluateAll((els) => els.map((e) => e.dataset.tile));
    for (const t of tiles) {
      await page.locator(`[data-tile="${t}"]`).click(); await settle(); await check(`open tile ${t} at week ${w}`);
      if (t === "wife" || t === "papa") {
        const boxes = page.locator('[role="dialog"] li button');
        const n = await boxes.count();
        for (let i = 0; i < n; i += 2) await boxes.nth(i).click();
        await settle(); await check(`ticked ${Math.ceil(n / 2)} ${t} boxes at week ${w}`);
      }
      if (t === "exercise") { await page.locator('[role="dialog"] button', { hasText: "+10" }).click(); await settle(); await check(`exercise +10 at week ${w}`); }
      await page.locator('[aria-label="close detail"]').click(); await settle(); await check(`close tile ${t} at week ${w}`);
    }
    await page.locator('[data-tile="baby"]').click(); await settle();
    await page.keyboard.press("Escape"); await settle(); await check(`escape closes sheet at week ${w}`);
  }
  // open AskSheet, close, change week
  await page.locator("nav button").first().click(); await settle(); await check("open text sheet");
  await page.mouse.click(195, 30); await settle(); await check("close sheet");
  await arrow(1);
}
// reload with existing localStorage
for (const lang of ["日本語", "한국어", "日/韓"]) {
  await setLang(lang);
  await page.reload(); await page.waitForSelector("[data-w]"); await check(`reload with storage (${lang})`);
  for (let w = 4; w <= 40; w++) await clickWeek(w);
}
console.log(`\nDONE: ${steps} steps, ${fails} failures. localStorage:`, await page.evaluate(() => Object.keys(localStorage).map((k) => k + "=" + localStorage[k].length)));
await browser.close();
