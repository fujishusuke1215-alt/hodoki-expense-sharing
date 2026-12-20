import { test, expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { pixelLength } from "../../lib/avatars";
import { parseWalicaCsv, exampleCsv } from "../../lib/walica-csv";
import { prepareImport } from "../../lib/import-ledger";

const header = "登録日,品目名,通貨,金額,払った人,借りている人\r\n";
const row = '2026/06/02,"カフェ,テラス",JPY,201,とも,あお/とも';
const sample = header + row + "\r\n2026/06/09,バス,JPY,101,あお,あお/とも";
const file = (text: string) => ({
  name: "payments.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("\uFEFF" + text),
});
async function upload(page: Page, text: string) {
  const choose = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /CSVファイルを選ぶ|選び直す/ }).click();
  await (await choose).setFiles(file(text));
}

async function openPreview(page: Page, text = sample) {
  await page.goto("/?import=walica");
  await upload(page, text);
  await expect(page.getByLabel("日程の名前")).toHaveValue("Walicaの履歴");
  await page.getByLabel("グループ名").fill("週末の食事会");
}

test("ホームの取込、保存後に別のブラウザーで再確認、アイコンと品目を変更しても精算を維持", async ({
  page,
  browser,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "WalicaのCSVを取り込む" }).click();
  await upload(page, sample);
  const form = page.getByRole("dialog");
  await expect(form.getByRole("status")).toContainText("302");
  await expect(form.getByRole("status")).toContainText("2026-06-02 〜 2026-06-09");
  await expect(form.locator(".import-plan li")).toContainText("50");
  await form.getByText("取り込む明細を確認", { exact: false }).click();
  await expect(form.getByRole("list", { name: "取り込む明細" }).getByRole("listitem")).toHaveCount(
    2,
  );
  await form.getByLabel("グループ名").fill("夏の遠足");
  await form.getByRole("button", { name: "取り込んで作成" }).click();
  await expect(page.getByRole("heading", { name: "夏の遠足" })).toBeVisible();
  await expect(page.locator(".summary-total")).toContainText("明細2件");
  await expect(page.getByLabel("表示する日程").locator("option")).toHaveText([
    "すべての日程",
    "Walicaの履歴（2026-06-09）",
    "日程なし",
  ]);
  await page.getByText("バス", { exact: true }).click();
  await expect(page.locator("details[open] .expense-detail li strong")).toHaveText([
    "￥50",
    "￥51",
  ]);
  await page.getByRole("button", { name: "バスを編集" }).click();
  await expect(page.locator(".allocation-list strong")).toHaveText(["￥50", "￥51"]);
  await page.getByLabel("何に使った？").fill("バス代");
  await page.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.getByText("バス代", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "メンバー 2" }).click();
  await page.getByRole("button", { name: "あおを編集" }).click();
  await page.getByRole("button", { name: /1人目のアイコン/ }).click();
  await page.getByRole("button", { name: "赤いキャップ", exact: true }).click();
  await page.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.locator(".balance-row [data-portrait=cap]")).toHaveCount(1);
  const other = await browser.newPage();
  try {
    await other.goto(page.url());
    await expect(other.locator(".plan-list b").last()).toHaveText("￥50");
    await expect(other.getByRole("button", { name: "あおからともへの精算を記録" })).toBeVisible();
    await expect(other.locator(".entry")).toHaveCount(2);
    await other.getByRole("button", { name: /メンバー/ }).click();
    await expect(other.locator(".balance-row [data-portrait=cap]")).toHaveCount(1);
    await expect(other.locator(".balance-stats")).toContainText(["負担 ￥151", "負担 ￥151"]);
    await other.screenshot({ path: info.outputPath("after.png"), animations: "disabled" });
  } finally {
    await other.close();
  }
});

test("形式不正、確認前、キャンセルでは保存しない。ファイルを選び直すと古い下書きも消える", async ({
  page,
}) => {
  let writes = 0;
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.url().includes("/api/groups")) writes++;
  });
  await page.goto("/?new=1");
  await page.getByLabel("グループ名").fill("作成途中");
  await page.getByRole("button", { name: "WalicaのCSVから作る" }).click();
  await upload(page, sample.replace("JPY", "USD"));
  await expect(page.getByRole("alert")).toContainText("2行目");
  await expect(page.getByRole("button", { name: "取り込んで作成" })).toHaveCount(0);
  await upload(page, sample);
  await expect(page.locator(".import-summary")).toBeVisible();
  await upload(page, header + row + "\n" + row);
  await expect(page.getByRole("checkbox")).toBeVisible();
  await page.getByRole("button", { name: "取り込んで作成" }).click();
  await expect(page.getByRole("checkbox")).toBeFocused();
  await upload(page, "wrong,format");
  await expect(page.getByRole("alert")).toContainText("見出し");
  await expect(page.locator(".import-summary")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("グループ名")).toHaveValue("作成途中");
  expect(writes).toBe(0);
  await page.goto("/demo");
  await expect(page.locator(".entry")).toHaveCount(3);
  await page.getByRole("button", { name: "その他" }).click();
  await expect(page.getByRole("button", { name: "CSV出力" })).toBeVisible();
  await expect(page.getByRole("button", { name: "CSV取込" })).toHaveCount(0);
});

async function openImport(page: Page) {
  await page.getByRole("button", { name: "その他" }).click();
  await page.getByRole("button", { name: "CSV取込" }).click();
}

test("既存グループに別の日程として追加し、同じ明細の再取込で二重計上しない", async ({ page }) => {
  await openPreview(page, exampleCsv);
  await page.getByRole("button", { name: "取り込んで作成" }).click();
  await page.getByRole("button", { name: "メンバー 3" }).click();
  await openImport(page);
  await upload(page, header + "2026/06/23,入場料,JPY,1200,はる,あお/みお");
  await expect(page.locator(".import-members")).toContainText("追加 1人");
  await page.getByLabel("日程の名前").fill("水族館");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "1件を追加" }).click();
  await expect(page.locator(".filter-status")).toContainText("表示中の1件");
  await expect(page.locator(".entry")).toHaveCount(1);
  await expect(page.locator(".summary-total")).toContainText("11,400");
  await openImport(page);
  await upload(page, exampleCsv);
  await expect(page.getByRole("alert")).toContainText("二重計上");
  await page.reload();
  await expect(page.locator(".entry")).toHaveCount(4);
  await expect(page.locator(".summary-total")).toContainText("11,400");
  await expect(page.getByRole("button", { name: "メンバー 4" })).toBeVisible();
});

test("取込APIで不正な行だけを取り残さず、再試行と並行実行は1回だけ保存", async ({ request }) => {
  const { group } = prepareImport(parseWalicaCsv(sample));
  group.title = "旅の思い出";
  const path = "/api/groups/import";
  for (const bad of [
    { activities: [] },
    { expenses: [] },
    { expenses: [group.expenses[0], { ...group.expenses[1], amount: -1 }] },
    { expenses: [{ ...group.expenses[0], remainderTo: ["missing"] }] },
  ]) {
    const response = await request.post(path, {
      data: { id: group.id, group: { ...group, ...bad } },
    });
    expect(response.status()).toBe(400);
    expect((await request.get("/api/groups/" + group.id)).status()).toBe(404);
  }
  const send = () => request.post(path, { data: { id: group.id, group } });
  const results = await Promise.all([send(), send()]);
  expect(results.map((r) => r.status()).sort()).toEqual([200, 201]);
  expect((await results[0].json()).group).toEqual((await results[1].json()).group);
  const replay = await request.post(path, {
    data: {
      id: group.id,
      group: {
        ...group,
        title: "別",
        activities: group.activities.map((a) => ({ ...a, id: "other" })),
        expenses: group.expenses.map((e) => ({ ...e, eventId: "other" })),
      },
    },
  });
  expect(replay.status()).toBe(409);
  const saved = await (await request.get("/api/groups/" + group.id)).json();
  expect(saved.group.title).toBe("旅の思い出");
  expect(saved.group.version).toBe(1);
  expect(saved.group.expenses).toHaveLength(2);
});

test("支払者を負担から外した行も含め、180件のCSVを全件保存できる", async ({ page }) => {
  const items = Array.from(
    { length: 180 },
    (_, i) => "2026/06/05,支払い" + i + ",JPY,101,さき," + (i % 3 === 0 ? "あき" : "さき/あき"),
  );
  await openPreview(page, header + items.join("\n"));
  await expect(page.locator(".import-summary")).toContainText("18,180");
  await page.getByRole("button", { name: "取り込んで作成" }).click();
  await expect(page.locator(".entry")).toHaveCount(180);
  await expect(page.getByRole("button", { name: "あきからさきへの精算を記録" })).toBeVisible();
  await expect(page.locator(".plan-bottom")).toContainText("12,120");
  await page.getByLabel("立て替えを検索").fill("支払い179");
  await expect(page.locator(".entry")).toHaveCount(1);
});

test("新規取込の応答を受け取れなくても同じ画面からグループを復元できる", async ({ page }) => {
  await openPreview(page);
  const attempted: string[] = [];
  await page.route("**/api/groups/import", async (route) => {
    const body = route.request().postDataJSON();
    attempted.push(body.id);
    expect(body.group.expenses).toHaveLength(2);
    expect(route.request().postData()).not.toContain("payments.csv");
    if (attempted.length === 1) {
      expect((await route.fetch()).status()).toBe(201);
      return route.abort("failed");
    }
    return route.continue();
  });
  const save = page.getByRole("button", { name: "取り込んで作成" });
  await save.click();
  await expect(page.getByRole("alert")).toContainText("確認できません");
  await save.click();
  await expect(page.locator(".entry")).toHaveCount(2);
  expect(attempted).toEqual([attempted[0], attempted[0]]);
  expect(new URL(page.url()).pathname).toBe("/g/" + attempted[0]);
});

test("上限の30人・500件を取り込んだ後も写真を保存できる", async ({ request }) => {
  const names = Array.from({ length: 30 }, (_, i) => "参加者" + i);
  const rows = Array.from({ length: 500 }, (_, i) => ({
    title: "交通費".repeat(25) + i,
    date: "2026-06-13",
    amount: 2999,
    payer: names[i % 30],
    participants: names,
  }));
  const { group } = prepareImport(rows);
  group.title = "全員分の交通費";
  const response = await request.post("/api/groups/import", { data: { id: group.id, group } });
  expect(response.status()).toBe(201);
  const initial = (await response.json()).group;
  initial.members[0].icon = { pixels: "A".repeat(pixelLength) };
  const updated = await request.put("/api/groups/" + group.id, {
    data: { version: 1, group: initial },
  });
  expect(updated.status()).toBe(200);
  const saved = (await updated.json()).group;
  expect(saved.expenses).toEqual(initial.expenses);
  expect(saved.members[0].icon.photoId).toBeTruthy();
});

test("既存グループへの取込中に他の人が編集した場合は上書きしない", async ({ page, request }) => {
  await openPreview(page);
  await page.getByRole("button", { name: "取り込んで作成" }).click();
  await openImport(page);
  await upload(page, exampleCsv);
  await page.getByRole("checkbox").check();
  const endpoint = "/api/groups/" + page.url().split("/").at(-1);
  const group = (await (await request.get(endpoint)).json()).group;
  const update = await request.put(endpoint, {
    data: { version: 1, group: { ...group, title: "変更済み" } },
  });
  expect(update.status()).toBe(200);
  await page.getByRole("button", { name: "3件を追加" }).click();
  await expect(page.getByRole("alert")).toContainText("上書きせず");
  await page.getByRole("button", { name: "閉じて最新版を表示" }).click();
  await expect(page.getByRole("heading", { name: "変更済み" })).toBeVisible();
  await expect(page.locator(".entry")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "メンバー 2" })).toBeVisible();
});

test("配布用CSVを保存し、そのまま読み込める", async ({ page }) => {
  await page.goto("/?import=walica");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "記入例のCSVをダウンロード" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("hodoki-example.csv");
  const contents = await readFile(await file.path());
  expect(contents.toString()).toBe("\uFEFF" + exampleCsv);
  await page
    .getByLabel("WalicaのCSVファイル")
    .setInputFiles({ name: file.suggestedFilename(), mimeType: "text/csv", buffer: contents });
  await expect(page.locator(".import-summary")).toContainText("10,200");
});

test("スマートフォン幅でも取込画面とプレビューの内容を確認できる", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?import=walica");
  await expect(page.getByRole("button", { name: /CSVファイルを選ぶ/ })).toBeVisible();
  const axe = async () => {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  };
  await axe();
  await upload(page, exampleCsv);
  await page.getByLabel("グループ名").fill("鎌倉日帰り旅");
  await expect(page.locator(".import-plan li")).toHaveCount(2);
  await page.getByRole("heading", { name: "CSVからグループを作る" }).click();
  await page.screenshot({ path: info.outputPath("import.png"), animations: "disabled" });
  await axe();
  await page.getByText("取り込む明細を確認", { exact: false }).click();
  await expect(page.getByRole("list", { name: "取り込む明細" })).toBeVisible();
  for (const width of [320, 375, 390, 412, 768, 1024, 1061, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    expect(
      await page
        .locator("dialog[open], .csv-import, .import-plan, .import-summary, .import-lines")
        .evaluateAll((ns) =>
          ns.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
        ),
    ).toEqual([]);
  }
  await page.getByRole("button", { name: "取り込んで作成" }).click();
  await expect(page.locator(".entry")).toHaveCount(3);
  await page.getByLabel("表示する日程").selectOption({ label: "Walicaの履歴（2026-06-13）" });
  for (const width of [320, 375, 390, 412, 768, 1024, 1061, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    expect(
      await page
        .locator("main,.list-actions,.list-tools,.outing-filter,.row-actions")
        .evaluateAll((ns) =>
          ns.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
        ),
    ).toEqual([]);
  }
});
