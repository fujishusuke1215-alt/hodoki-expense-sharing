import { test, expect } from "@playwright/test";

test("負担0%の人がいる設定を再度開いても、全員均等と表示しない", async ({ page }) => {
  await page.goto("/demo");
  const defaults = page.getByRole("button", { name: /グループの分け方/ }).first();
  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "分け方を保存" });
  await defaults.click();
  await expect(save).toBeDisabled();
  await dialog.getByRole("button", { name: "割合を指定" }).click();
  for (const [name, value] of [
    ["はる", "50"],
    ["そうた", "0"],
    ["みお", "50"],
  ]) {
    await dialog.getByLabel(name + "の割合").fill(value);
  }
  await save.click();
  await expect(page.locator(".plan-bottom")).toContainText("3,000");
  await defaults.click();
  await expect(dialog.getByRole("button", { name: "割合を指定" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(dialog.getByLabel("そうたの割合")).toHaveValue("0");
  await expect(save).toBeDisabled();
  await dialog.getByRole("button", { name: "全員で均等" }).click();
  await save.click();
  await expect(defaults).toContainText("均等");
});

test("トップの例でカフェ代だけを切り替え、その結果からサンプルを開ける", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/groups")) calls.push(r.method());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /誰が、誰に/ })).toBeVisible();
  const ticket = page.locator(".ticket");
  await expect(ticket).toContainText("2,400");
  await expect(ticket).toContainText("600");
  await page.getByRole("button", { name: "全員", exact: true }).click();
  await expect(ticket).toContainText("2,200");
  await expect(ticket).toContainText("1,000");
  await page.getByRole("link", { name: /この例で/ }).click();
  await expect(page.locator(".plan-bottom")).toContainText("3,200");
  await expect(page.locator(".plan-list")).toContainText("2,200");
  await page.getByRole("button", { name: /みおからはる/ }).click();
  await page.getByLabel("金額（円）").fill("1,000");
  await page.getByRole("button", { name: "精算記録を保存" }).click();
  await expect(page.locator(".plan-list")).toContainText("1,200");
  await expect(page.locator(".summary-total")).toContainText("10,200");
  await page.getByRole("button", { name: "元に戻す" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "元に戻す" }).click();
  await expect(page.locator(".plan-list")).toContainText("2,200");
  expect(calls).toHaveLength(0);
});

test("新規は参加者で均等に割り、保存済みのグループ設定と個別の参加者は編集時に復元する", async ({
  page,
}) => {
  await page.goto("/demo");
  const form = page.getByRole("dialog");
  const option = (name: string) => form.getByRole("button", { name, exact: true });
  await page
    .getByRole("button", { name: /グループの分け方/ })
    .first()
    .click();
  await option("割合を指定").click();
  await form.getByLabel("はるの割合").fill("80");
  await form.getByLabel("そうたの割合").fill("0");
  await form.getByLabel("みおの割合").fill("20");
  await form.getByLabel("これまでの負担額を変えない").uncheck();
  await option("分け方を保存").click();
  await page.locator(".add-main").click();
  await expect(option("参加者を選ぶ")).toHaveAttribute("aria-pressed", "true");
  await form.getByLabel("金額（円）").fill("2000");
  await expect(form.getByLabel("そうたを含める")).not.toBeChecked();
  await expect(form.locator(".allocation strong")).toHaveText(["￥1,000", "￥0", "￥1,000"]);
  await option("グループ設定").click();
  await expect(form.locator(".allocation strong")).toHaveText(["￥1,600", "￥0", "￥400"]);
  await option("参加者を選ぶ").click();
  await form.getByLabel("はるを含める").uncheck();
  await form.getByLabel("みおを含める").uncheck();
  await expect(option("立て替えを保存")).toBeDisabled();
  await expect(form.getByRole("alert")).toContainText("1人以上");
  await option("キャンセル").click();
  await page.getByText("海辺のランチ", { exact: true }).click();
  await page.getByRole("button", { name: "海辺のランチを編集" }).click();
  await expect(option("グループ設定")).toHaveAttribute("aria-pressed", "true");
  await option("キャンセル").click();
  await page.getByText("カフェ", { exact: true }).click();
  await page.getByRole("button", { name: "カフェを編集" }).click();
  await expect(option("参加者を選ぶ")).toHaveAttribute("aria-pressed", "true");
  await expect(form.getByLabel("そうたを含める")).not.toBeChecked();
  await expect(form.locator(".allocation strong")).toHaveText(["￥600", "￥0", "￥600"]);
});

test("選択中の日程から追加を始め、新しい日程をやめても元の日程と割合が残る", async ({ page }) => {
  await page.goto("/demo");
  await page.getByLabel("表示する日程").selectOption("outing");
  await page.getByRole("button", { name: "この日の立て替えを追加" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("何に使った？").fill("ホテル代");
  await form.getByLabel("金額（円）").fill("10000");
  await form.getByRole("button", { name: "割合を指定" }).click();
  for (const [name, value] of [
    ["はる", "50"],
    ["そうた", "20"],
    ["みお", "30"],
  ])
    await form.getByLabel(name + "の割合").fill(value);
  await form.getByRole("button", { name: "日程を追加" }).click();
  await expect(form.getByLabel("日程の日付")).toHaveValue("2026-06-13");
  await form.getByLabel("日程の日付").fill("2026-08-08");
  await form.getByRole("button", { name: "追加をやめる" }).click();
  await expect(form.getByRole("combobox", { name: "日程", exact: true })).toHaveValue("outing");
  await expect(form.getByLabel("支払日")).toHaveValue("2026-06-13");
  await expect(form.locator(".allocation strong")).toHaveText(["￥5,000", "￥2,000", "￥3,000"]);
  await form.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".entry").filter({ hasText: "ホテル代" })).toContainText(
    "鎌倉・江の島",
  );
  await expect(page.getByLabel("表示する日程").getByRole("option")).toHaveCount(3);
});

test("精算記録を編集・削除しても支出は変わらず、2件とも返せば精算完了になる", async ({ page }) => {
  await page.goto("/demo");
  const pay = async (name: string) => {
    await page.getByRole("button", { name: name + "からはるへの精算を記録" }).click();
    await expect(page.getByRole("dialog")).toContainText("お金は送られません");
    await page.getByRole("button", { name: "精算記録を保存" }).click();
  };
  await pay("みお");
  await pay("そうた");
  await expect(page.getByRole("heading", { name: "精算完了" })).toBeVisible();
  await page.getByRole("button", { name: /精算履歴/ }).click();
  await page.getByRole("button", { name: "みおからはるへの精算記録を編集" }).click();
  await page.getByLabel("金額（円）").fill("1500");
  await page.getByLabel("メモ（任意）").fill("おつり");
  await page.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.locator(".repay-row").filter({ hasText: "おつり" })).toBeVisible();
  await expect(page.locator(".plan-bottom")).toContainText("900");
  await page.getByRole("button", { name: "みおからはるへの精算記録を削除" }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page.locator(".plan-bottom")).toContainText("2,400");
  await expect(page.locator(".summary-total")).toContainText("10,200");
  await page.reload();
  await expect(page.locator(".plan-bottom")).toContainText("3,000");
});

test("一部を返すときは残額を案内し、返し過ぎや同じ人の選択に気付ける", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: /みおからはる/ }).click();
  const dialog = page.getByRole("dialog");
  const amount = dialog.getByLabel("金額（円）");
  await expect(dialog.getByRole("status")).toContainText("残高は0円");
  await amount.fill("2500");
  await expect(dialog.getByRole("status")).toContainText("超えて");
  await amount.fill("1000");
  await expect(dialog.getByRole("status")).toContainText("1,400");
  await dialog.getByLabel("受け取った人").selectOption({ label: "みお" });
  await dialog.getByRole("button", { name: "精算記録を保存" }).click();
  await expect(dialog.getByRole("alert")).toContainText("別のメンバー");
  await dialog.getByLabel("受け取った人").selectOption({ label: "はる" });
  await dialog.getByRole("button", { name: "精算記録を保存" }).click();
  await expect(page.locator(".plan-list")).toContainText("1,400");
  await expect(page.locator(".plan-bottom")).toContainText("2,000");
  await expect(page.locator(".summary-total")).toContainText("10,200");
});

test("選んだ人だけで端数を配分し、明細の負担割合を変更してから削除できる", async ({ page }) => {
  await page.goto("/demo");
  await page.locator(".add-main").click();
  await page.getByLabel("何に使った？").fill("おみやげ");
  await page.getByLabel("金額（円）").fill("１，００１");
  await expect(page.getByRole("button", { name: "参加者を選ぶ" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByLabel("そうたを含める").uncheck();
  await expect(page.locator(".allocation strong")).toHaveText(["￥501", "￥0", "￥500"]);
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".summary-total")).toContainText("11,201");
  await expect(page.locator(".plan-list")).toContainText("2,900");
  await page.getByText("おみやげ", { exact: true }).click();
  await page.getByRole("button", { name: "おみやげを編集" }).click();
  await page.getByRole("button", { name: "割合を指定" }).click();
  await page.getByLabel("はるの割合").fill("25");
  await expect(page.getByRole("button", { name: "変更を保存" })).toBeDisabled();
  await page.getByLabel("そうたの割合").fill("25");
  await expect(page.locator(".allocation strong")).toHaveText(["￥250", "￥250", "￥501"]);
  await page.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.locator(".plan-bottom")).toContainText("3,751");
  await page.locator(".entry summary").filter({ hasText: "おみやげ" }).click();
  await page.getByRole("button", { name: "おみやげを削除" }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page.locator(".summary-total")).toContainText("10,200");
});

test("一覧の追加ボタンは表示中の日程と支払日を引き継ぎ、日程なしにも切り替えられる", async ({
  page,
}) => {
  await page.goto("/demo");
  const actions = page.getByRole("group", { name: "日程と立て替えの追加" });
  const select = page.getByLabel("表示する日程");
  const form = page.getByRole("dialog");
  await actions.getByRole("button", { name: "立て替えを追加" }).click();
  const selected = form.getByRole("combobox", { name: "日程", exact: true });
  await expect(selected).toHaveValue("");
  await page.keyboard.press("Escape");
  await select.selectOption("outing");
  await page.getByLabel("立て替えを検索").fill("ランチ");
  await actions.getByRole("button", { name: "この日の立て替えを追加" }).click();
  await expect(selected).toHaveValue("outing");
  await expect(form.getByLabel("支払日")).toHaveValue("2026-06-13");
  await form.getByLabel("何に使った？").fill("拝観料");
  await form.getByLabel("金額（円）").fill("900");
  await form.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(select).toHaveValue("outing");
  await expect(page.locator(".filter-status")).toContainText("表示中の4件　￥11,100");
  await expect(page.locator(".entry").filter({ hasText: "拝観料" })).toContainText("鎌倉・江の島");
  await select.selectOption("none");
  await expect(page.locator(".entry")).toHaveCount(0);
  await actions.getByRole("button", { name: "立て替えを追加" }).click();
  await expect(selected).toHaveValue("");
});

test("検索と日程の絞り込みは精算額に影響せず、日程を消しても支払いは残る", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "日程を追加" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("日程の名前").fill("横浜");
  await dialog.getByLabel("日付").fill("2026-07-02");
  await dialog.getByRole("button", { name: "日程を追加" }).click();
  await expect(page.locator(".filter-status")).toContainText("表示中の0件");
  await expect(page.locator(".plan-bottom")).toContainText("3,000");
  await page.getByRole("button", { name: "この日の立て替えを追加" }).click();
  await expect(dialog.getByLabel("支払日")).toHaveValue("2026-07-02");
  await dialog.getByLabel("何に使った？").fill("お茶");
  await dialog.getByLabel("金額（円）").fill("600");
  await dialog.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".filter-status")).toContainText("表示中の1件");
  await page.getByRole("button", { name: "横浜を編集" }).click();
  await dialog.getByLabel("日程の名前").fill("海辺");
  await dialog.getByRole("button", { name: "変更を保存" }).click();
  await page.getByRole("button", { name: "海辺を削除" }).click();
  await dialog.getByRole("button", { name: "削除する" }).click();
  await expect(page.locator(".entry")).toHaveCount(4);
  await page.getByLabel("立て替えを検索").fill("お茶");
  await expect(page.locator(".entry")).toHaveCount(1);
  await expect(page.locator(".summary-total")).toContainText("10,800");
  await page.getByRole("button", { name: "絞り込みを解除" }).click();
  await expect(page.locator(".entry")).toHaveCount(4);
});
