import { expect, test, type Page } from "@playwright/test";
import { buildOrder, buildSession, buildSnapshot, buildStage } from "../../ui/src/test-utils";

const task = buildSession({
  id: "ui-motion",
  title: "Review interaction states",
  status: "running",
});
const snapshot = buildSnapshot({
  active: [task],
  sessions: [task],
  orders: [
    buildOrder({
      id: "motion",
      stages: [buildStage({ task_key: "execute", session_id: task.id, status: "active" })],
    }),
  ],
});

async function openBoard(page: Page) {
  // Block live updates and control requests. The running Noodle instance is
  // used only to serve the compiled UI.
  await page.addInitScript(() => localStorage.setItem("noodle.language", "en"));
  await page.route("**/api/control", (route) => route.abort());
  await page.route("**/api/snapshot", (route) => route.fulfill({ json: snapshot }));
  let finish: (() => void) | undefined;
  await page.routeWebSocket("**/api/ws", (ws) => {
    finish = () => {
      const done = { ...task, status: "completed" };
      ws.send(
        JSON.stringify({
          type: "snapshot",
          data: buildSnapshot({ recent: [done], sessions: [done] }),
        }),
      );
    };
  });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await expect(page.locator(".session-board")).toBeVisible();
  await expect.poll(() => Boolean(finish)).toBe(true);
  return () => finish?.();
}

for (const motion of ["no-preference", "reduce"] as const) {
  test(`board updates and keyboard disclosure with motion set to ${motion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const finish = await openBoard(page);
    const summary = page.getByRole("button", { name: /Review interaction states/ });
    await summary.focus();
    await summary.press("Enter");
    await expect(page.getByRole("list", { name: "Pipeline" })).toBeVisible();
    await page.keyboard.press("Tab");
    const link = page.getByRole("link", { name: "Open session" });
    await expect(link).toBeFocused();
    await expect(link).toHaveAttribute("href", "/actor/ui-motion");
    await page.keyboard.press("Escape");
    await expect(summary).toBeFocused();
    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".card-fold")).toHaveJSProperty("inert", true);

    // Capture the first rendered frame after the push, rather than guessing
    // how long the motion will last on the test machine.
    await page.evaluate(() => {
      const board = document.querySelector(".session-board")!;
      const observer = new MutationObserver(() => {
        const moved = board.querySelector('[data-lane="history"] article');
        if (!moved) return;
        observer.disconnect();
        board.setAttribute("data-moved", String(moved.getAnimations().length > 0));
        const digit = document.querySelector('[data-filter="ACTIVE"] .digit-reel')!;
        board.setAttribute("data-ticked", String(digit.getAnimations().length > 0));
      });
      observer.observe(board, { childList: true, subtree: true });
    });
    finish();
    const history = page.getByRole("region", { name: "Finished" });
    await expect(history.getByRole("article")).toHaveCount(1);
    const board = page.locator(".session-board");
    await expect(board).toHaveAttribute("data-moved", String(motion === "no-preference"));
    await expect(board).toHaveAttribute("data-ticked", String(motion === "no-preference"));
    await expect(page.locator('[data-filter="ACTIVE"]')).toContainText("0");
    await expect(page.locator('[data-filter="COMPLETED"]')).toContainText("1");
    if (motion === "reduce") {
      await expect(page.locator(".card-fold")).toHaveCSS("transition-duration", "0s");
      await expect(page.locator(".session-board")).toHaveCSS("animation-duration", "0s");
    }
  });
}

test("mobile drawer closes and segmented controls track rapid selections", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await openBoard(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("List").click();
  await button("Board").click();
  await button("Open menu").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button("Open menu")).toBeFocused();
  const marker = page.locator(".session-tools .selection-marker");
  await expect
    .poll(() =>
      marker.evaluate((el) => {
        const selected = el.parentElement!.querySelector('[aria-pressed="true"]')!;
        const a = el.getBoundingClientRect(),
          b = selected.getBoundingClientRect();
        return Math.abs(a.left - b.left) + Math.abs(a.width - b.width);
      }),
    )
    .toBeLessThan(1.5);
  for (const width of [320, 375, 768, 1024, 1320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => page.locator(".session-grid").evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
  }
});
