import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { exampleTrip } from "../../lib/sample";
import type { ExpenseGroup } from "../../lib/types";

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const dialog = (page: Page) => page.getByRole("dialog", { name: "CSV出力" });
const allZip = /5種類のCSVをまとめて/;
const lineCount = (data: Uint8Array) => Buffer.from(data).toString().split("\r\n").length - 2;

async function openExport(page: Page) {
  await button(page, "その他").click();
  await button(page, "CSV出力").click();
}

async function shared(request: APIRequestContext, empty = false): Promise<ExpenseGroup> {
  const g = exampleTrip();
  const create = await request.post("/api/groups", {
    data: { title: "みんなの旅行", members: g.members, shares: g.shares },
  });
  expect(create.status()).toBe(201);
  const { group } = await create.json();
  if (empty) return group;
  const activities = [...g.activities, { id: "other", title: "旅の準備", date: "2026-05-05" }];
  const expenses = [
    ...g.expenses,
    {
      ...g.expenses[1],
      id: "e4",
      eventId: "other",
      title: "前売り券",
      date: "2026-05-03",
      amount: 501,
    },
    { ...g.expenses[2], id: "e5", eventId: null, title: "会費", amount: 120 },
  ];
  const repayments = Array.from({ length: 36 }, (_, i) => ({
    id: "record" + i,
    fromId: "mio",
    toId: "haru",
    amount: 10,
    date: "2026-06-15",
    note: "返済メモ" + i,
  }));
  const saved = await request.put("/api/groups/" + group.id, {
    data: { version: 1, group: { ...group, activities, expenses, repayments } },
  });
  expect(saved.status()).toBe(200);
  return (await saved.json()).group;
}

async function download(page: Page, name: string | RegExp) {
  const [file] = await Promise.all([
    page.waitForEvent("download", { timeout: 8000 }),
    button(page, name).click(),
  ]);
  const contents = await readFile(await file.path());
  const modal = dialog(page);
  await expect(modal.getByRole("status")).toContainText("ダウンロードを開始");
  if (!(await modal.locator("code").isVisible()))
    await modal.getByText("ファイル名と照合値を確認").click();
  await expect(modal.locator("code")).toHaveText(
    createHash("sha256").update(contents).digest("hex"),
  );
  await expect(modal).toContainText(file.suggestedFilename());
  return { name: file.suggestedFilename(), contents };
}

test("共有グループの立て替え、返済、収支、精算案を同じ版のZIPで保存しても台帳を変更しない", async ({
  page,
  request,
}) => {
  const group = await shared(request);
  const endpoint = "/api/groups/" + group.id;
  await page.goto("/g/" + group.id);
  await button(page, "精算履歴 36").click();
  await expect(page.locator(".repay-row")).toHaveCount(30);
  await openExport(page);
  await expect(dialog(page)).toContainText("第2版");
  await expect(dialog(page)).toContainText("36行");
  const { name, contents } = await download(page, allZip);
  expect(name).toMatch(/^Hodoki_みんなの旅行_全日程_記録一式_v2_\d{8}-\d{6}\.zip$/);
  const files = unzipSync(contents);
  expect(files["00_記録の見方.txt"]).toBeTruthy();
  expect(lineCount(files["03_精算履歴.csv"])).toBe(36);
  expect(lineCount(files["01_立て替え明細.csv"])).toBe(5);
  expect(lineCount(files["02_負担内訳.csv"])).toBe(15);
  expect(lineCount(files["04_メンバー別収支.csv"])).toBe(3);
  const history = Buffer.from(files["03_精算履歴.csv"]).toString();
  expect(history).toContain('"2026-06-15","みお","はる",10,"返済メモ0"');
  expect(history).toContain("返済メモ35");
  expect(history).not.toContain("未精算");
  const aggregate = Object.values(files)
    .map((f) => Buffer.from(f).toString())
    .join("");
  expect(aggregate).not.toContain(group.id);
  expect(aggregate).not.toContain("http");
  expect(aggregate).toContain("Hodoki 共有グループ");
  expect(aggregate).toContain("精算案（未精算）");
  expect((await (await request.get(endpoint)).json()).group).toEqual(group);
});

test("一覧の検索と日程を区別し、選択回と日程なしに絞って明細を保存できる", async ({
  page,
  request,
}) => {
  const group = await shared(request);
  await page.goto("/g/" + group.id);
  await page.getByLabel("表示する日程").selectOption("other");
  await page.getByLabel("立て替えを検索").fill("該当なし");
  await expect(page.locator(".entry")).toHaveCount(0);
  await openExport(page);
  const selector = dialog(page).getByLabel("出力する日程");
  await expect(selector).toHaveValue("other");
  await expect(dialog(page)).toContainText("￥501");
  await expect(button(page, /精算履歴のCSV/)).toHaveCount(0);
  const { contents } = await download(page, "立て替え明細のCSVをダウンロード");
  expect(contents.subarray(0, 3).toString("hex")).toBe("efbbbf");
  const text = contents.toString();
  expect(lineCount(contents)).toBe(1);
  expect(text).toContain('"2026-05-03","前売り券","そうた",501');
  expect(text).toContain('"旅の準備","2026-05-05"');
  expect(text).not.toContain("カフェ");
  await selector.selectOption("none");
  await expect(dialog(page).getByText("ファイル名と照合値を確認")).toHaveCount(0);
  const only = unzipSync((await download(page, /2種類のCSVをまとめて/)).contents);
  expect(Object.keys(only).filter((s) => s.endsWith(".csv"))).toEqual([
    "01_立て替え明細.csv",
    "02_負担内訳.csv",
  ]);
  expect(Buffer.from(only["01_立て替え明細.csv"]).toString()).toContain("会費");
  await selector.selectOption("all");
  await expect(dialog(page)).toContainText("￥10,821");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("表示する日程")).toHaveValue("other");
  await expect(page.getByLabel("立て替えを検索")).toHaveValue("該当なし");
});

test("取込直後もWalicaの元の支払日、負担者と端数を取得できる", async ({ page }) => {
  const csv = [
    "登録日,品目名,通貨,金額,払った人,借りている人",
    '2026/06/11,"食事,朝",JPY,101,あお,みどり/あか',
    "2026/06/12,精算,JPY,101,あお,みどり/あか",
  ].join("\r\n");
  await page.goto("/?import=walica");
  await page
    .getByLabel("WalicaのCSVファイル")
    .setInputFiles({ name: "travel.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByLabel("グループ名").fill("初夏の旅");
  await button(page, "取り込んで作成").click();
  await expect(page.locator(".entry")).toHaveCount(2);
  await openExport(page);
  const zipped = unzipSync((await download(page, allZip)).contents);
  const detail = Buffer.from(zipped["01_立て替え明細.csv"]).toString();
  expect(detail).toContain(
    '"2026-06-11","食事,朝","あお",101,"均等",2,51,50,"","Walicaの履歴","2026-06-12"',
  );
  expect(detail).toContain('"2026-06-12","精算","あお",101,"均等",2,50,51,""');
  expect(lineCount(zipped["02_負担内訳.csv"])).toBe(6);
  expect(lineCount(zipped["03_精算履歴.csv"])).toBe(0);
  expect(Buffer.from(zipped["04_メンバー別収支.csv"]).toString()).toContain(
    '"みどり",0,101,0,0,-101,',
  );
});

test("他のメンバーが先に編集したら古い画面での出力を止めて最新の版を確認させる", async ({
  page,
  request,
}) => {
  const group = await shared(request);
  await page.goto("/g/" + group.id);
  await button(page, "メンバー 3").click();
  await openExport(page);
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  const response = await request.put("/api/groups/" + group.id, {
    data: { version: group.version, group: { ...group, title: "変更後の旅行" } },
  });
  expect(response.status()).toBe(200);
  await button(page, allZip).click();
  await expect(dialog(page).getByRole("alert")).toContainText("出力を止めました");
  expect(downloads).toHaveLength(0);
  await button(page, "最新の内容を表示").click();
  await expect(page.getByRole("heading", { name: "変更後の旅行" })).toBeVisible();
  await openExport(page);
  const result = await download(page, /メンバー別収支のCSV/);
  expect(result.name).toContain("変更後の旅行_全日程_メンバー別収支_v3_");
  expect(result.contents.toString()).toContain("変更後の旅行");
  expect(downloads).toHaveLength(1);
});

test("通信できなければ古い台帳で代用せず、復旧後に1度だけ保存する", async ({ page, request }) => {
  const group = await shared(request);
  await page.goto("/g/" + group.id);
  await openExport(page);
  const endpoint = "**/api/groups/" + group.id;
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  await page.route(endpoint, (route) => route.abort("failed"), { times: 1 });
  await button(page, /精算履歴のCSV/).click();
  await expect(dialog(page).getByRole("alert")).toContainText("通信状況");
  expect(downloads).toHaveLength(0);
  await download(page, /精算履歴のCSV/);
  expect(downloads).toHaveLength(1);
  await expect(dialog(page).getByRole("alert")).toHaveCount(0);
});

test("空グループではダウンロードせず、サンプルの変更はサンプルと明記して端末だけで出力", async ({
  page,
  request,
}) => {
  const group = await shared(request, true);
  await page.goto("/g/" + group.id);
  await openExport(page);
  await expect(dialog(page)).toContainText("まだ立て替えや精算の記録がありません");
  await expect(button(page, /まとめて保存/)).toHaveCount(0);
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/groups")) calls.push(r.method());
  });
  await page.goto("/demo");
  await button(page, /みおからはるへの精算を記録/).click();
  await page.getByLabel("金額（円）").fill("1000");
  await page.getByLabel("メモ（任意）").fill("手渡し");
  await button(page, "精算記録を保存").click();
  await openExport(page);
  const { name, contents } = await download(page, /精算履歴のCSV/);
  expect(name).toContain("サンプル");
  expect(contents.toString()).toContain('"みお","はる",1000,"手渡し"');
  expect(contents.toString()).toContain("Hodoki サンプル");
  await dialog(page).getByLabel("出力する日程").selectOption("none");
  await expect(dialog(page)).toContainText("この日程には立て替えがありません");
  await expect(button(page, /まとめて保存/)).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("CSV出力を狭い画面とキーボードで操作できる", async ({ page, request }, info) => {
  const group = await shared(request);
  await page.goto("/g/" + group.id);
  const open = button(page, "その他");
  await expect(button(page, "CSV取込")).toHaveCount(0);
  await expect(button(page, "CSV出力")).toHaveCount(0);
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(open).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(button(page, "CSV取込")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "CSV出力")).toBeFocused();
  await page.keyboard.press("Enter");
  const layout = async () => {
    const overflow = await page
      .locator(
        "main,dialog,.bar-content,.tab-buttons,.export-sheet,.export-files,.export-actions,.export-result",
      )
      .evaluateAll((nodes) =>
        nodes
          .filter((el) => el.scrollWidth - el.clientWidth > 1)
          .map((el) => el.className || el.tagName),
      );
    expect(overflow).toEqual([]);
  };
  const accessible = async () => {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 2).map((el) => [el.target, el.failureSummary]),
      ]),
    ).toEqual([]);
  };
  await expect(dialog(page)).toBeVisible();
  for (const width of [320, 360, 375, 390, 412, 620, 621, 768, 781, 930, 1060, 1280]) {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 950 });
    await layout();
    if ([320, 390, 1280].includes(width))
      await page.screenshot({
        path: info.outputPath("export-" + width + ".png"),
        animations: "disabled",
      });
  }
  await accessible();
  await page.setViewportSize({ width: 320, height: 640 });
  await download(page, /負担内訳のCSV/);
  await layout();
  await accessible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(open).toHaveAttribute("aria-expanded", "false");
  await open.click();
  await expect(button(page, "CSV取込")).toBeVisible();
  await layout();
  await page.screenshot({ path: info.outputPath("tools-320.png"), animations: "disabled" });
  await accessible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(button(page, "CSV出力")).toHaveCount(0);
  await open.click();
  await page.getByRole("heading", { name: "立て替え合計" }).click();
  await expect(open).toHaveAttribute("aria-expanded", "false");
});
