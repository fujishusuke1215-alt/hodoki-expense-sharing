import { expect, test, type Page } from "@playwright/test";

async function groupPage(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "グループを作る" }).first().click();
  const form = page.getByRole("dialog");
  await expect(form).toContainText("誰でも閲覧・編集");
  await form.getByLabel("グループ名").fill("週末のキャンプ");
  await form.getByLabel("1人目のニックネーム").fill("なつ");
  await form.getByLabel("2人目のニックネーム").fill("ひろ");
  await form.getByRole("button", { name: "メンバーを追加" }).click();
  await form.getByLabel("3人目のニックネーム").fill("さき");
  await form.getByRole("button", { name: "グループを作成" }).click();
  await expect(page.getByRole("heading", { name: "週末のキャンプ" })).toBeVisible();
  await expect(page).toHaveURL(/\/g\/[0-9a-f-]{36}$/);
}

async function startExpense(page: Page, title: string, amount: string) {
  await page.locator(".add-main").click();
  await page.getByLabel("何に使った？").fill(title);
  await page.getByLabel("金額（円）").fill(amount);
}

test("初めての日程と立て替えを1回で保存し、次の明細にも日程を引き継ぐ", async ({ page }) => {
  await groupPage(page);
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "PUT") writes.push(req.url());
  });
  await startExpense(page, "前売り券", "3101");
  const form = page.getByRole("dialog");
  await expect(form.getByRole("button", { name: "参加者を選ぶ" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await form.getByLabel("立て替えた人").selectOption({ label: "ひろ" });
  await form.getByLabel("ひろを含める").uncheck();
  await form.getByLabel("支払日").fill("2026-06-07");
  await form.getByRole("button", { name: "日程を追加" }).click();
  await expect(form.getByLabel("日程の名前")).toBeFocused();
  await expect(form.getByLabel("日程の日付")).toHaveValue("2026-06-07");
  await form.getByLabel("支払日").fill("2026-06-08");
  await expect(form.getByLabel("日程の日付")).toHaveValue("2026-06-08");
  await form.getByLabel("日程の日付").fill("2026-07-12");
  await form.getByLabel("支払日").fill("2026-06-09");
  await expect(form.getByLabel("日程の日付")).toHaveValue("2026-07-12");
  await form.getByLabel("日程の名前").fill("   ");
  const save = form.getByRole("button", { name: "日程と立て替えを保存" });
  await save.click();
  await expect(form.getByRole("alert")).toContainText("日程の名前");
  await form.getByLabel("日程の名前").fill("  夏フェス  ");
  await expect(form.locator(".allocation strong")).toHaveText(["￥1,551", "￥0", "￥1,550"]);
  expect(writes).toHaveLength(0);
  await save.click();
  await expect(page.locator(".filter-status")).toContainText("表示中の1件");
  await expect(page.locator(".entry")).toContainText("2026年6月9日");
  await expect(page.locator(".entry")).toContainText("夏フェス");
  expect(writes).toHaveLength(1);
  const { group } = await (await page.request.get(writes[0])).json();
  expect(group.version).toBe(2);
  expect(group.activities).toHaveLength(1);
  expect(group.activities[0]).toMatchObject({ title: "夏フェス", date: "2026-07-12" });
  expect(group.expenses).toHaveLength(1);
  const [a, b, c] = group.members;
  expect(group.expenses[0]).toMatchObject({
    title: "前売り券",
    date: "2026-06-09",
    amount: 3101,
    eventId: group.activities[0].id,
    payerId: b.id,
    shares: { [a.id]: 50, [b.id]: 0, [c.id]: 50 },
  });
  await page.getByRole("button", { name: "この日の立て替えを追加" }).click();
  await expect(form.getByLabel("支払日")).toHaveValue("2026-07-12");
  await expect(form.getByRole("combobox", { name: "日程", exact: true })).toHaveValue(
    group.activities[0].id,
  );
  await expect(form.getByLabel("ひろを含める")).toBeChecked();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByText("前売り券", { exact: true }).click();
  await page.getByRole("button", { name: "前売り券を編集" }).click();
  await expect(form.getByLabel("ひろを含める")).not.toBeChecked();
  await expect(form.getByLabel("支払日")).toHaveValue("2026-06-09");
  await expect(form.getByRole("combobox", { name: "日程", exact: true })).toHaveValue(
    group.activities[0].id,
  );
});

test("共有グループで日程の追加を取り消しても明細は残り、フォームを閉じるとどちらも保存されない", async ({
  page,
}) => {
  await groupPage(page);
  await startExpense(page, "駐車場", "600");
  const form = page.getByRole("dialog");
  await form.getByLabel("なつを含める").uncheck();
  const add = form.getByRole("button", { name: "日程を追加" });
  await add.click();
  await form.getByLabel("日程の名前").fill("取り消す日程");
  await form.getByRole("button", { name: "追加をやめる" }).click();
  await expect(add).toBeFocused();
  await expect(form.getByLabel("何に使った？")).toHaveValue("駐車場");
  await expect(form.getByLabel("金額（円）")).toHaveValue("600");
  await expect(form.getByLabel("なつを含める")).not.toBeChecked();
  await add.click();
  await expect(form.getByLabel("日程の名前")).toHaveValue("");
  await form.getByLabel("日程の名前").fill("キャンセルする日程");
  await form.getByRole("button", { name: "キャンセル" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "週末のキャンプ" })).toBeVisible();
  await expect(page.getByLabel("表示する日程")).toHaveCount(0);
  await expect(page.locator(".entry")).toHaveCount(0);
});

test("日程の上限に達したら新規作成を止め、登録済みの日程は選べる", async ({ page }) => {
  await groupPage(page);
  const endpoint = "/api/groups/" + page.url().split("/").at(-1);
  const { group } = await (await page.request.get(endpoint)).json();
  const activities = Array.from({ length: 200 }, (_, i) => ({
    id: "day" + i,
    title: "旅行" + i,
    date: i === 190 ? "2026-05-04" : "2026-05-03",
  }));
  const result = await page.request.put(endpoint, {
    data: { version: group.version, group: { ...group, activities } },
  });
  expect(result.status()).toBe(200);
  await page.reload();
  await startExpense(page, "お弁当", "1000");
  const form = page.getByRole("dialog");
  await expect(form.getByRole("button", { name: "日程を追加" })).toHaveCount(0);
  await expect(form).toContainText("日程は200件まで");
  const select = form.getByRole("combobox", { name: "日程", exact: true });
  await expect(select.getByRole("option").nth(1)).toContainText("旅行190");
  await select.selectOption("day190");
  await form.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".entry")).toContainText("旅行190");
  const saved = await (await page.request.get(endpoint)).json();
  expect(saved.group.activities).toEqual(activities);
  expect(saved.group.expenses[0].eventId).toBe("day190");
});

test("作成・共有・別ブラウザーの編集・端末の履歴と共有データの分離", async ({ page, browser }) => {
  await groupPage(page);
  await startExpense(page, "テント代", "30,000");
  await expect(page.locator(".allocation strong")).toHaveText(["￥10,000", "￥10,000", "￥10,000"]);
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".plan-bottom")).toContainText("20,000");
  await page.getByRole("button", { name: "共有", exact: true }).click();
  const url = await page.getByRole("dialog").getByRole("textbox").inputValue();
  expect(url).toBe(page.url());
  await page.keyboard.press("Escape");
  const other = await browser.newPage({ locale: "ja-JP" });
  await other.goto(url);
  await other.getByRole("button", { name: "ひろからなつへの精算を記録" }).click();
  await other.getByRole("button", { name: "精算記録を保存" }).click();
  await expect(other.locator(".plan-bottom")).toContainText("10,000");
  await page.getByRole("button", { name: "更新", exact: true }).click();
  await expect(page.locator(".plan-bottom")).toContainText("10,000");
  await page.getByRole("link", { name: "ホーム", exact: true }).click();
  await page.getByRole("button", { name: "グループ履歴" }).click();
  await expect(page.getByRole("link", { name: "週末のキャンプ" })).toBeVisible();
  await page.getByRole("button", { name: "週末のキャンプを履歴から外す" }).click();
  await page.getByRole("button", { name: "履歴から外す", exact: true }).click();
  await expect(page.getByRole("link", { name: "週末のキャンプ" })).toHaveCount(0);
  await other.reload();
  await expect(other.locator(".plan-bottom")).toContainText("10,000");
  await other.close();
});

test("古い画面から保存しても、先に保存した内容を上書きしない", async ({ page, browser }) => {
  await groupPage(page);
  const other = await browser.newPage();
  await other.goto(page.url());
  await startExpense(other, "駐車代", "900");
  await other.getByRole("dialog").getByRole("button", { name: "日程を追加" }).click();
  await other.getByLabel("日程の名前").fill("競合した日程");
  await startExpense(page, "ガソリン", "3000");
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".summary-total")).toContainText("3,000");
  await other.getByRole("button", { name: "日程と立て替えを保存" }).click();
  await expect(other.getByRole("alert")).toContainText("上書きせず");
  await expect(other.locator('dialog input[placeholder="例：みんなの昼食"]')).toHaveValue("駐車代");
  await expect(other.getByLabel("日程の名前")).toHaveValue("競合した日程");
  await other.getByRole("button", { name: "閉じて最新版を表示" }).click();
  await expect(other.locator(".entry")).toHaveCount(1);
  await expect(other.locator(".entry")).toContainText("ガソリン");
  await expect(other.getByLabel("表示する日程")).toHaveCount(0);
  await other.close();
});

test("保存した後に応答が途切れても、同じ明細を再登録しない", async ({ page }) => {
  await groupPage(page);
  await startExpense(page, "レンタル", "4200");
  await page.getByRole("dialog").getByRole("button", { name: "日程を追加" }).click();
  await page.getByLabel("日程の名前").fill("はじめてのスキー");
  await page.route("**/api/groups/*", async (route) => {
    if (route.request().method() === "PUT") {
      const persisted = await route.fetch();
      expect(persisted.status()).toBe(200);
      return route.abort("failed");
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "日程と立て替えを保存" }).click();
  await expect(page.getByRole("alert")).toContainText("保存結果を確認できません");
  await page.getByRole("button", { name: "閉じて最新版を表示" }).click();
  await expect(page.locator(".entry")).toHaveCount(1);
  await expect(page.locator(".summary-total")).toContainText("4,200");
  await expect(page.locator(".entry")).toContainText("はじめてのスキー");
  await expect(
    page.getByLabel("表示する日程").getByRole("option", { name: /はじめてのスキー/ }),
  ).toHaveCount(1);
});

test("途中参加と割合変更で、以前の支出は選択どおりに維持する", async ({ page }) => {
  await groupPage(page);
  await startExpense(page, "買い出し", "3000");
  await page.getByRole("button", { name: "グループ設定" }).click();
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await page.getByRole("button", { name: /メンバー/ }).click();
  await page.getByRole("button", { name: "メンバーを追加" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ニックネーム").fill("そら");
  await expect(dialog.getByLabel("これまでの負担額を変えない")).toBeChecked();
  await dialog.getByRole("button", { name: "メンバーを追加" }).click();
  const sora = page.locator(".balance-row").filter({ hasText: "そら" });
  await expect(sora).toContainText("精算なし");
  await page.reload();
  await expect(page.locator(".plan-bottom")).toContainText("2,000");
  await startExpense(page, "夕食", "4000");
  await page.getByRole("button", { name: "グループ設定" }).click();
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await page
    .getByRole("button", { name: /グループの分け方/ })
    .first()
    .click();
  await dialog.getByRole("button", { name: "割合を指定" }).click();
  for (const [i, name] of ["なつ", "ひろ", "さき", "そら"].entries()) {
    await dialog.getByLabel(name + "の割合").fill(String([40, 20, 20, 20][i]));
  }
  await dialog.getByLabel("これまでの負担額を変えない").uncheck();
  await dialog.getByRole("button", { name: "分け方を保存" }).click();
  await expect(page.locator(".plan-bottom")).toContainText("4,400");
  await page.getByRole("button", { name: /メンバー/ }).click();
  await expect(sora).toContainText("800");
  await expect(page.getByRole("button", { name: "なつを削除" })).toBeDisabled();
  await page.getByRole("button", { name: "そらを編集" }).click();
  await page.getByLabel("ニックネーム").fill("ゆき");
  await page.getByRole("button", { name: "変更を保存" }).click();
  await page.getByRole("button", { name: "ゆきを削除" }).click();
  await page.getByRole("button", { name: "メンバーを外す" }).click();
  await expect(page.locator(".balance-row")).toHaveCount(3);
  await page.getByRole("button", { name: "グループ名を変更" }).click();
  await dialog.getByLabel("グループ名").fill("友達とキャンプ");
  await dialog.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.getByRole("heading", { name: "友達とキャンプ" })).toBeVisible();
});

test("リンク切れは戻り先とともに表示する", async ({ page }) => {
  await page.goto("/g/not-a-real-group");
  await expect(page.getByRole("alert")).toContainText("共有リンクを確認");
  await expect(page.getByRole("link", { name: "ホーム", exact: true })).toHaveAttribute(
    "href",
    "/",
  );
});

test("共有のキャンセルと失敗を区別し、精算メモには編集リンクを含めない", async ({ page }) => {
  await page.addInitScript(() => {
    let calls = 0;
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => {
        if (data.url !== location.href) throw new Error("共有先が違います");
        if (++calls === 1) throw new DOMException("cancel", "AbortError");
        throw new Error("unavailable");
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new Error("unavailable");
        },
      },
    });
  });
  await groupPage(page);
  await startExpense(page, "宿泊費", "15000");
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await page.getByRole("button", { name: "共有", exact: true }).click();
  const share = page.getByRole("button", { name: "共有先を選ぶ" });
  await share.click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await share.click();
  await expect(page.getByRole("alert")).toContainText("リンクをコピー");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "精算メモをコピー" }).click();
  const note = await page.getByRole("dialog").getByRole("textbox").inputValue();
  expect(note).toContain("5,000");
  expect(note).not.toContain("/g/");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
