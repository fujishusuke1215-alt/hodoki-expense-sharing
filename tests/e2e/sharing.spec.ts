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
  await startExpense(page, "ガソリン", "3000");
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".summary-total")).toContainText("3,000");
  await other.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(other.getByRole("alert")).toContainText("上書きせず");
  await expect(other.locator('dialog input[placeholder="例：みんなの昼食"]')).toHaveValue("駐車代");
  await other.getByRole("button", { name: "閉じて最新版を表示" }).click();
  await expect(other.locator(".entry")).toHaveCount(1);
  await expect(other.locator(".entry")).toContainText("ガソリン");
  await other.close();
});

test("保存した後に応答が途切れても、同じ明細を再登録しない", async ({ page }) => {
  await groupPage(page);
  await startExpense(page, "レンタル", "4200");
  await page.route("**/api/groups/*", async (route) => {
    if (route.request().method() === "PUT") {
      const persisted = await route.fetch();
      expect(persisted.status()).toBe(200);
      return route.abort("failed");
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.getByRole("alert")).toContainText("保存結果を確認できません");
  await page.getByRole("button", { name: "閉じて最新版を表示" }).click();
  await expect(page.locator(".entry")).toHaveCount(1);
  await expect(page.locator(".summary-total")).toContainText("4,200");
});

test("途中参加と割合変更で、以前の支出は選択どおりに維持する", async ({ page }) => {
  await groupPage(page);
  await startExpense(page, "買い出し", "3000");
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
