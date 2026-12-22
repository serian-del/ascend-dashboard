// Opens the demo in a headless browser, walks every tab, logs an entry and opens a run.
// Fails on any page error. With --screenshots it also refreshes docs/*.png.
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url), shots = process.argv.includes("--screenshots");
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
const page = await browser.newPage({viewport: {width: 1180, height: 900}, deviceScaleFactor: 1.5});
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const shot = async (name, target = page) => { if (shots) await target.screenshot({path: fileURLToPath(new URL(`docs/${name}.png`, root))}); };

await page.goto(new URL("index.html", root).href);
await page.waitForFunction(() => /entries saved/.test(document.getElementById("dbStatus").textContent));
await page.waitForFunction(() => /Synced/.test(document.getElementById("stravaStatus").textContent));

for (const tab of ["summary", "running", "gym", "looks", "fuel", "mind", "log"]) {
  await page.click(`.nav a[data-v=${tab}]`);
  await page.waitForSelector(`#view-${tab}`, {state: "visible"});
  const text = await page.innerText(".wrap");
  assert.ok(!/NaN|undefined|\[object/.test(text), `${tab} tab has no broken values`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.ok(!wide, `${tab} tab doesn't scroll sideways`);
  // the summary shot shows the header; the others start at the panel worth showing
  const top = {running: "#loadStats", gym: "#gymStats", mind: "#readingPanel"}[tab];
  await page.evaluate(sel => { const el = sel && document.querySelector(sel); scrollTo(0, el ? (el.closest(".panel") || el).getBoundingClientRect().top + scrollY - 76 : 0); }, top);
  await page.waitForTimeout(200);
  if (["summary", "running", "gym", "mind"].includes(tab)) await shot(tab);
}

// logging a meal adds an entry and closes the sheet
await page.click(".nav a[data-v=fuel]");
const before = await page.locator("#fuelToday .meal").count();
await page.click("#fuelPresets [data-preset=bowl]");
await page.waitForFunction(n => document.querySelectorAll("#fuelToday .meal").length === n + 1, before);

// a study session earns XP
await page.click(".nav a[data-v=mind]");
const xp = async () => +(await page.innerText("#xpNow")).replace(/\D/g, "");
const xp0 = await xp();
await page.click("#view-mind .qlog [data-log=study]");
await page.fill("#f-st-min", "20");
await page.click("#logForm button[type=submit]");
await page.waitForFunction(() => !document.getElementById("sheet").open);
assert.equal(await xp(), xp0 + 20, "20 minutes of study earn 20 XP");

// Notion sync answers
await page.click("#notionSync");
await page.waitForFunction(() => /Synced just now/.test(document.getElementById("notionStatus").textContent));

// a run opens with splits and a route
await page.click(".nav a[data-v=running]");
await page.click("#runTable tr[data-runrow]");
await page.waitForSelector("#runBody .routemap");
await page.waitForTimeout(2800); // let the toast go
await shot("run-detail", page.locator("#runSheet"));
await page.click("#runClose");

await page.setViewportSize({width: 390, height: 844});
for (const tab of ["summary", "running", "gym", "looks", "fuel", "mind", "log"]) {
  await page.click(`.nav a[data-v=${tab}]`);
  await page.waitForSelector(`#view-${tab}`, {state: "visible"});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} fits a phone`);
}
await browser.close();
assert.deepEqual(errors, [], "no page errors");
console.log("ok: every tab renders, logging works, no page errors");
