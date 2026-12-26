import { chromium } from "playwright";
import { createApp } from "./server.ts";
const app = createApp(":memory:");
const origin = await app.listen({ port: 0 });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const timed = await browser.newPage();
  await timed.goto(origin);
  await timed.getByRole("button", { name: "Start game" }).click();
  await timed.getByRole("timer").waitFor();
  await timed.getByText("Time’s up!").waitFor({ timeout: 19000 });
  await timed.getByText(/· \+0 pts/).waitFor();
  await timed.close();
  console.log("Passed automatic timeout");
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    page.setDefaultTimeout(4000);
    page.on("pageerror", console.error);
    await page.goto(origin);
    const click = (name) => page.getByRole("button", { name }).click();
    await page.waitForSelector(".home");
    await page.evaluate(() => document.fonts.ready);
    if (width === 375) await click(/Two players/);
    await click("Start game");
    await page.waitForSelector(width === 375 ? ".center" : ".play");
    await page.reload();
    await click(/Resume/);
    for (let i = 0; i < (width === 375 ? 6 : 5); i++) {
      if (width === 375) await click(/ready/);
      if (i >= 4) await page.waitForSelector("text=Zoomer Shot · 10 pts");
      await page.fill("input", "wrong");
      if (i === 0) {
        await page.getByRole("checkbox").check();
        await click("Risk it");
        await page.waitForSelector("text=Double missed");
        await click("Next round");
        continue;
      }
      await click(/^Guess$/);
      await page.waitForSelector("text=2 guesses left");
      await click("Give up");
      if (i >= 4) await page.waitForSelector(".clue");
      await click(i === (width === 375 ? 5 : 4) ? "See results" : "Next round");
    }
    await page.waitForSelector("text=played today");
    await page.reload();
    await page.waitForSelector("text=played today");
    console.log("Passed", width);
  }
} finally {
  await browser.close();
  await app.close();
}
