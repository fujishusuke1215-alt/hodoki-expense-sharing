import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function fits(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0);
  const errors = await page
    .locator(
      "dialog[open],main,.bar-content,.group-actions,.plan-list,.plan-bottom,.record,.ticket,.record-body,.switcher,.list-tools,.list-actions,.face-grid,.member-input,.expense-dates,.activity-label,.actions,.expense-form .form-pair",
    )
    .evaluateAll((nodes) =>
      nodes
        .filter((el) => el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 1)
        .map((el) => el.className || el.tagName),
    );
  expect(errors).toEqual([]);
}

async function accessible(page: Page) {
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    scan.violations.map((v) => [
      v.id,
      v.help,
      v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
    ]),
  ).toEqual([]);
}

test("トップ、入力、サンプル、精算記録の主要画面でアクセシビリティを検査", async ({ page }) => {
  await page.goto("/");
  await accessible(page);
  const open = page.getByRole("button", { name: "グループを作る" }).first();
  await open.click();
  await expect(page.getByLabel("グループ名")).toBeFocused();
  await accessible(page);
  const icon = page.getByRole("button", { name: /1人目のアイコン/ });
  await icon.click();
  await expect(page.locator(".face-grid button")).toHaveCount(12);
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(icon).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.getByRole("link", { name: "サンプルで試す" }).click();
  await expect(page.getByRole("heading", { name: "鎌倉日帰り旅" })).toBeVisible();
  await accessible(page);
  await page.locator(".add-main").click();
  await accessible(page);
  await page.getByRole("dialog").getByRole("button", { name: "日程を追加" }).click();
  await accessible(page);
  await page.getByRole("button", { name: "割合を指定" }).click();
  await accessible(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /みおからはる/ }).click();
  await accessible(page);
});

test("登録前の入力ミスを表示し、キーボードから閉じられる", async ({ page }) => {
  await page.goto("/?new=1");
  const form = page.getByRole("dialog");
  await expect(form).toBeVisible();
  await form.getByLabel("グループ名").fill("部活");
  await form.getByLabel("1人目のニックネーム").fill("あき");
  await form.getByRole("button", { name: "グループを作成" }).click();
  await expect(form.getByRole("alert")).toContainText("2人分");
  await form.getByLabel("2人目のニックネーム").fill("あき");
  await form.getByRole("button", { name: "グループを作成" }).click();
  await expect(form.getByRole("alert")).toContainText("同じ名前");
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
});

test("スマホのホームメニューから履歴・取込・使い方を開き、閉じると元の位置に戻れる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "サンプルで試す" })).toBeInViewport({ ratio: 1 });
  const trigger = page.getByRole("button", { name: "その他" });
  const menu = page.getByRole("group", { name: "ホームの操作" });
  await trigger.press("Enter");
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("button", { name: "グループ履歴" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "最近のグループ" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await menu.getByRole("button", { name: "CSV取込" }).click();
  await expect(page.getByRole("heading", { name: "CSVからグループを作る" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await menu.getByRole("link", { name: "使い方" }).click();
  await expect(page.getByRole("heading", { name: "使い方とよくある質問" })).toBeInViewport();
  await expect(menu).toBeHidden();
});

test("スマホで残額と返す相手が一目でわかり、行から一部だけ返して日程別に追加できる", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo");
  const balance = page.locator(".plan-bottom");
  const total = page.locator(".summary-total strong");
  await expect(balance).toHaveText("￥3,000");
  await expect(total).toHaveText("￥10,200");
  await expect(page.getByRole("heading", { name: /これからの精算.*2件/ })).toHaveCount(1);
  expect((await balance.boundingBox())!.y).toBeLessThan((await total.boundingBox())!.y);
  expect((await balance.boundingBox())!.height).toBeGreaterThan(
    (await total.boundingBox())!.height,
  );
  const add = page.locator(".add-main");
  await expect(add).toBeInViewport({ ratio: 1 });
  const row = page.getByRole("button", { name: /みおからはるへの精算を記録.*2,400/ });
  await expect(row.locator('[data-portrait="ponytail"]')).toBeVisible();
  const names = (await row.locator(".plan-names").boundingBox())!;
  const amount = (await row.locator(":scope > b").boundingBox())!;
  expect(names.x + names.width).toBeLessThanOrEqual(amount.x);
  expect(Math.abs(names.y + names.height / 2 - amount.y - amount.height / 2)).toBeLessThan(2);
  await row.press("Enter");
  await page.getByLabel("金額（円）").fill("1000");
  await page.getByRole("button", { name: "精算記録を保存" }).click();
  await expect(balance).toHaveText("￥2,000");
  await expect(total).toHaveText("￥10,200");
  await page.getByLabel("表示する日程").selectOption("outing");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByLabel("立て替えを検索").fill("切符");
  await expect(page.locator(".entry")).toHaveCount(1);
  await fits(page);
  await page.locator(".entry summary").focus();
  await page.keyboard.press("End");
  await expect(add).toBeInViewport({ ratio: 1 });
  await expect(add).toHaveText("この日の立て替えを追加");
  await add.click();
  await expect(page.getByLabel("支払日")).toHaveValue("2026-06-13");
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
});

for (const width of [320, 375, 390, 412, 768, 1024, 1280]) {
  test(`${width}pxでトップ・精算・割合・メンバーを操作できる`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page.getByRole("img", { name: /海辺/ })).toBeVisible();
    await page.locator("picture img").evaluate((image: HTMLImageElement) => image.decode());
    await fits(page);
    await page.screenshot({ path: info.outputPath("home.png"), animations: "disabled" });
    await page.getByRole("link", { name: "サンプルで試す" }).click();
    await expect(page.locator(".summary-plan")).toBeVisible();
    await fits(page);
    await page.screenshot({
      path: info.outputPath("demo.png"),
      animations: "disabled",
      fullPage: true,
    });
    await page.getByLabel("表示する日程").selectOption("outing");
    await fits(page);
    await page
      .locator(".list-tools")
      .screenshot({ path: info.outputPath("outing.png"), animations: "disabled" });
    await page.getByRole("button", { name: "この日の立て替えを追加" }).click();
    await expect(page.getByLabel("支払日")).toHaveValue("2026-06-13");
    await page.getByLabel("何に使った？").fill("入場料");
    await page.getByLabel("金額（円）").fill("900");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(3);
    if (width >= 375) await expect(dialog.getByLabel("みおを含める")).toBeInViewport({ ratio: 1 });
    await fits(page);
    if ([320, 390, 1280].includes(width))
      await page.screenshot({ path: info.outputPath("add.png"), animations: "disabled" });
    await dialog.getByRole("button", { name: "日程を追加" }).click();
    await dialog.getByLabel("日程の名前").fill("美術館巡り");
    await fits(page);
    if ([320, 390, 1280].includes(width))
      await page.screenshot({ path: info.outputPath("new-activity.png"), animations: "disabled" });
    await page.getByRole("button", { name: "割合を指定" }).click();
    await fits(page);
    await page.getByRole("button", { name: "キャンセル" }).click();
    await page.getByRole("button", { name: /メンバー/ }).click();
    await page.getByRole("button", { name: "みおを編集" }).click();
    await page.getByRole("button", { name: /3人目のアイコン/ }).click();
    await expect(
      page.getByRole("button", { name: "しま模様の服とポニーテール", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await fits(page);
    await page.getByRole("button", { name: "赤いキャップ" }).click();
    await page.getByLabel("ニックネーム").fill("ながい名前".repeat(8));
    await page.getByRole("button", { name: "変更を保存" }).click();
    await expect(page.locator(".balance-row")).toHaveCount(3);
    await expect(page.locator('.balance-row [data-portrait="cap"]')).toHaveCount(1);
    await fits(page);
    await page.getByRole("button", { name: /精算履歴/ }).click();
    await expect(page.getByText("まだ精算の記録はありません")).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("30人の長い名前や大きい金額が小さな画面でも切れない", async ({ page, request }, info) => {
  const members = Array.from({ length: 30 }, (_, i) => ({
    id: "person" + i,
    name: "旅行の参加者".repeat(6) + String(i + 1),
  }));
  const initial = {
    title: "みんなで海へ".repeat(12),
    members,
    shares: Object.fromEntries(members.map((m) => [m.id, 100 / 30])),
  };
  const created = await request.post("/api/groups", { data: initial });
  expect(created.status()).toBe(201);
  const { group } = await created.json();
  const expenses = [
    {
      id: "one",
      title: "全員分の宿泊代",
      amount: 100000000,
      payerId: members[0].id,
      date: "2026-07-10",
      shares: null,
    },
    {
      id: "two",
      title: "全員分の食事代",
      amount: 99000000,
      payerId: members[1].id,
      date: "2026-07-11",
      shares: null,
    },
  ];
  const changed = await request.put("/api/groups/" + group.id, {
    data: { version: 1, group: { ...group, expenses } },
  });
  expect(changed.status()).toBe(200);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/g/" + group.id);
  const total = page.locator(".summary-total strong");
  await expect(total).toContainText("199,000,000");
  for (const width of [320, 430, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.screenshot({
      path: info.outputPath("group-" + width + ".png"),
      animations: "disabled",
    });
    await fits(page);
    const lines = await total.evaluate(
      (el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
    );
    expect(lines, "合計を桁の途中で折り返さない").toBeLessThan(1.1);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await page.locator(".add-main").click();
  await page.getByLabel("金額（円）").fill("100000000");
  await fits(page);
  await page.getByRole("dialog").getByRole("button", { name: "日程を追加" }).click();
  await fits(page);
  await page.getByRole("button", { name: "割合を指定" }).click();
  await fits(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /メンバー/ }).click();
  await expect(page.locator(".balance-row")).toHaveCount(30);
  await fits(page);
});
