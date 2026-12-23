import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:8787";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : "chrome",
});
const pages = [];
try {
  for (let i = 0; i < 3; i++) {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", console.error);
    page.on("response", (r) => {
      if (!r.ok()) console.log(r.url(), r.status());
    });
    pages.push(page);
    await page.goto(base);
    await page.getByText("Mock Mode").waitFor();
  }
  const [a, b, c] = pages;
  const chat = await b.locator(".chat").boundingBox();
  const settings = await b.locator(".config").boundingBox();
  assert(chat.x >= settings.x + settings.width);
  assert.equal(chat.y, settings.y);
  await b
    .getByLabel("Lobby message", { exact: true })
    .fill("Ready? <b>hello</b>");
  await b.getByLabel("Lobby message", { exact: true }).press("Enter");
  await c.getByText("Ready? <b>hello</b>").waitFor();
  await c.setViewportSize({ width: 320, height: 180 });
  await c.locator(".preview").waitFor();
  assert(await c.locator("main").isHidden());
  assert(
    await c.evaluate(
      () =>
        document.documentElement.scrollHeight === 180 &&
        document.documentElement.scrollWidth === 320,
    ),
  );
  await c.setViewportSize({ width: 375, height: 740 });
  await c.getByText("Ready? <b>hello</b>").waitFor();
  assert(
    (await c.locator(".chat").boundingBox()).y >
      (await c.locator("footer").boundingBox()).y,
  );
  await c.getByLabel("Lobby message", { exact: true }).fill("Yes");
  await c.getByLabel("Send message").click();
  await b.getByText("Yes", { exact: true }).waitFor();
  const minutes = (p) => p.getByRole("button", { name: "6 min", exact: true });
  assert(await minutes(b).isDisabled());
  await minutes(a).click();
  await c
    .locator(".times button[aria-pressed=true]", { hasText: "6 min" })
    .waitFor();
  await a.reload();
  await a.getByText("Mock Mode").waitFor();
  await a.getByText("Yes", { exact: true }).waitFor();
  for (const [title, hidden] of [
    ["Animals", "Chameleon"],
    ["Locations", "Spy"],
  ]) {
    const folder = "/" + title.toLowerCase() + "/";
    const hiddenImage = folder + hidden.toLowerCase() + ".jpg";
    await a.locator(".pack", { hasText: title }).click();
    await b.locator(".pack[aria-pressed=true]", { hasText: title }).waitFor();
    await a.getByRole("button", { name: /Start Game/ }).click();
    for (const p of pages) await p.getByText("Your assignment").waitFor();
    const cards = await Promise.all(
      pages.map((p) => p.locator(".assignment img").getAttribute("src")),
    );
    assert.equal(cards.filter((src) => src === hiddenImage).length, 1);
    assert(cards.every((src) => src.startsWith(folder)));
    assert.equal(new Set(cards).size, 2);
    assert.equal(await b.getByText("End Round").count(), 0);
    for (const p of pages)
      await p.waitForFunction(
        () => document.querySelector(".assignment img")?.naturalWidth > 0,
      );
    await b.reload();
    await b.getByText("Your assignment").waitFor();
    assert.equal(
      await b.locator(".assignment img").getAttribute("src"),
      cards[1],
    );
    async function checkGrid(page) {
      await page.locator(".places").waitFor();
      assert(
        await page.evaluate(() => {
          const tiles = [...document.querySelectorAll(".places button")];
          return (
            tiles.length === 30 &&
            tiles.every((tile) => {
              const box = tile.getBoundingClientRect();
              return (
                box.top >= 0 &&
                box.bottom <= window.innerHeight + 1 &&
                tile.scrollHeight <= tile.clientHeight + 1
              );
            })
          );
        }),
      );
    }
    const spyIndex = cards.indexOf(hiddenImage);
    const spy = pages[spyIndex];
    assert.equal(await spy.locator("textarea").count(), 0);
    assert.equal(await spy.locator(".places button").count(), 30);
    assert.equal(await spy.locator(".places img").count(), 30);
    await checkGrid(spy);
    await spy
      .locator(".places img")
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    assert(
      (
        await spy
          .locator(".places img")
          .evaluateAll((images) => images.map((img) => img.getAttribute("src")))
      ).every((src) => src.startsWith(folder) && src !== hiddenImage),
    );
    await spy.locator(".places button").first().click();
    await spy.locator(".excluded").waitFor();
    const agent = pages.find((p) => p !== spy);
    assert.equal(await agent.locator("textarea").count(), 0);
    assert.equal(await agent.locator(".notes .avatar").count(), 2);
    await agent.getByText("Add note").first().click();
    await agent.locator("textarea").fill("Test note");
    await agent.getByText("Hide", { exact: true }).click();
    const toggle = agent.getByRole("button", { name: title, exact: true });
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await toggle.click();
    await checkGrid(agent);
    await toggle.click();
    await agent.getByText("View note").click();
    assert.equal(await agent.locator("textarea").inputValue(), "Test note");
    const location = await agent.locator(".briefing h2").innerText();
    const start = await agent.getByRole("timer").innerText();
    await agent.waitForTimeout(1200);
    assert.notEqual(await agent.getByRole("timer").innerText(), start);
    await a.getByText("End Round").click();
    for (const [i, p] of pages.entries()) {
      await p
        .locator(".ballot button")
        .nth(i === spyIndex ? 0 : spyIndex - Number(i < spyIndex))
        .click();
      await p.getByText("Lock vote").click();
    }
    await spy.getByText(hidden + " caught").waitFor();
    await checkGrid(spy);
    await spy
      .getByRole("button", { name: new RegExp("^" + location + "$", "i") })
      .click();
    await spy.getByText(/Lock guess/).click();
    await a.getByText("Scoreboard").waitFor();
    assert.equal(await a.locator(".scores .avatar").count(), 3);
    await a.getByText("Back to Lobby").click();
    await b.getByText("Mission lobby").waitFor();
    await b.getByText(/Say hello/).waitFor();
  }
  await a.close();
  await b.locator(".times button:enabled").first().waitFor();
  assert(await minutes(c).isDisabled());
  console.log(
    "PASS: lobby chat, compact preview, three players, permissions, shared settings, reload, private cards, end game and host transfer",
  );
} catch (e) {
  for (const p of pages)
    if (!p.isClosed())
      console.log((await p.locator("body").innerText()).slice(0, 150));
  throw e;
} finally {
  await browser.close();
}
