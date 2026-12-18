import { expect, test, type Page } from "@playwright/test";
import { decode, encode } from "fast-png";
import { iconSize, pixelLength } from "../../lib/avatars";
import { exampleTrip } from "../../lib/sample";

function panorama() {
  // Distinct halves make the crop measurable after a real upload and download.
  const data = new Uint8Array(240 * 120 * 3);
  for (let i = 0; i < 240 * 120; i++) data[i * 3 + (i % 240 < 120 ? 0 : 2)] = 255;
  return {
    name: "private-marker.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      encode({ width: 240, height: 120, channels: 3, data, text: { Title: "private-marker" } }),
    ),
  };
}

function chooseIcon(page: Page, n: number) {
  return page.getByRole("button", { name: new RegExp("^" + n + "人目のアイコンを選ぶ") }).click();
}
async function pick(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "端末から画像を選ぶ" }).click();
  await (await chooser).setFiles(file);
}

test("作成時に切り抜いた画像とイラストが共有され、画像を外すと古いURLでは取得できない", async ({
  page,
  browser,
  request,
}, info) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/groups")) writes.push(r.postData() ?? "");
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?new=1");
  await page.getByLabel("グループ名").fill("川沿いのピクニック");
  await page.getByLabel("1人目のニックネーム").fill("さくら");
  await page.getByLabel("2人目のニックネーム").fill("ひなた");
  await chooseIcon(page, 1);
  await expect(page.getByText(/保存したアイコンは共有リンク/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("picker.png"), animations: "disabled" });
  await pick(page, panorama());
  await page.getByRole("slider", { name: "拡大" }).press("ArrowRight");
  await page.getByRole("slider", { name: "左右" }).press("Home");
  await expect(page.getByRole("slider", { name: "左右" })).toHaveValue("0");
  await page.screenshot({ path: info.outputPath("crop.png"), animations: "disabled" });
  await page.getByRole("button", { name: "この画像を使う" }).click();
  await chooseIcon(page, 2);
  await page.getByRole("button", { name: "赤いキャップ", exact: true }).click();
  await expect(page.locator(".member-input canvas")).toHaveCount(1);
  expect(writes).toEqual([]);
  await page.getByRole("button", { name: "グループを作成" }).click();
  await expect(page.getByRole("heading", { name: "川沿いのピクニック" })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].includes("private-marker")).toBe(false);
  expect(JSON.parse(writes[0]).members[0].icon.pixels).toHaveLength(pixelLength);
  const path = "/api/groups/" + new URL(page.url()).pathname.split("/").at(-1);
  const { group } = await (await request.get(path)).json();
  expect(group.members[1].icon).toBe("cap");
  expect(Object.keys(group.members[0].icon)).toEqual(["photoId"]);
  const photoPath = path + "/avatars/" + group.members[0].icon.photoId;
  const response = await request.get(photoPath);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  const content = await response.body();
  expect(content.includes("private-marker")).toBe(false);
  const image = decode(content);
  expect([image.width, image.height]).toEqual([iconSize, iconSize]);
  const center = ((iconSize * iconSize) / 2 + iconSize / 2) * 4;
  expect([...image.data.slice(center, center + 4)]).toEqual([255, 0, 0, 255]);
  expect([...image.data.slice(0, 4)]).toEqual([255, 255, 255, 255]);

  const other = await browser.newPage({ locale: "ja-JP" });
  try {
    const fetched = other.waitForResponse((r) => r.url().endsWith(photoPath));
    await other.goto(page.url());
    expect((await fetched).status()).toBe(200);
    await other.getByRole("button", { name: /メンバー/ }).click();
    await expect(other.locator(".balance-row .photo-image")).toHaveCount(1);
    await expect(other.locator('.balance-row [data-portrait="cap"]')).toHaveCount(1);
    await other.getByRole("button", { name: "さくらを編集" }).click();
    await other.getByLabel("ニックネーム").fill("さく");
    await other.getByRole("button", { name: "変更を保存" }).click();
    await expect(other.getByRole("button", { name: "さくを編集" })).toBeVisible();
    expect((await request.get(photoPath)).status()).toBe(200);
    await other.getByRole("button", { name: "さくを編集" }).click();
    await chooseIcon(other, 1);
    await other.getByRole("button", { name: "頭文字を使う" }).click();
    await other.getByRole("button", { name: "変更を保存" }).click();
    await expect(other.locator(".balance-row .photo-image")).toHaveCount(0);
    expect((await request.get(photoPath)).status()).toBe(404);
    await page.reload();
    await expect(page.locator(".people .avatar").first()).toHaveText("さ");
    await expect(page.locator('.people [data-portrait="cap"]')).toHaveCount(1);
  } finally {
    await other.close();
  }
});

test("サンプルは画像も端末内だけで試せて、壊れた画像や容量超過で選択中の顔を失わない", async ({
  page,
}, info) => {
  const api: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/groups")) api.push(r.method());
  });
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/demo");
  await page.getByRole("button", { name: /メンバー/ }).click();
  await page.getByRole("button", { name: "はるを編集" }).click();
  await chooseIcon(page, 1);
  const file = panorama();
  await pick(page, { ...file, buffer: Buffer.from("<svg/>") });
  await expect(page.getByRole("alert")).toContainText("JPEG");
  await pick(page, { ...file, buffer: file.buffer.subarray(0, 16) });
  await expect(page.getByRole("alert")).toContainText("読み込めません");
  await pick(page, { ...file, buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.getByRole("alert")).toContainText("10MB");
  await expect(
    page.getByRole("button", { name: "オレンジの服とボブヘア", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await pick(page, "public/friends.webp");
  await expect(page.getByRole("slider", { name: "左右" })).toBeVisible();
  await page.getByRole("button", { name: "戻る", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('.icon-trigger [data-portrait="bob"]')).toHaveCount(1);
  await chooseIcon(page, 1);
  await pick(page, "public/friends.webp");
  const view = page.getByRole("img", { name: "切り抜く範囲のプレビュー" });
  const bounds = await view.boundingBox();
  if (!bounds) throw new Error("Missing crop preview");
  await page.mouse.move(bounds.x + 45, bounds.y + 80);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 160, bounds.y + 80, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole("slider", { name: "左右" })).not.toHaveValue("0.5");
  await page.screenshot({ path: info.outputPath("small-screen.png"), animations: "disabled" });
  await page.getByRole("button", { name: "この画像を使う" }).click();
  await page.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.locator(".balance-row canvas.photo")).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.people [data-portrait="bob"]')).toHaveCount(1);
  expect(api).toEqual([]);
});

test("画像だけを選んだメンバーが作成時に抜け落ちない", async ({ page }) => {
  await page.goto("/?new=1");
  await page.getByLabel("グループ名").fill("夏の旅行");
  await page.getByLabel("1人目のニックネーム").fill("あき");
  await page.getByLabel("2人目のニックネーム").fill("はる");
  await page.getByRole("button", { name: "メンバーを追加" }).click();
  await chooseIcon(page, 3);
  await page.getByRole("button", { name: "赤いキャップ" }).click();
  await page.getByRole("button", { name: "グループを作成" }).click();
  await expect(page.getByRole("alert")).toContainText("3人目のニックネーム");
  await expect(page.getByLabel("3人目のニックネーム")).toBeFocused();
  await page.getByLabel("3人目のニックネーム").fill("ゆき");
  await page.getByRole("button", { name: "グループを作成" }).click();
  await expect(page.locator(".people .avatar")).toHaveCount(3);
  await expect(page.locator('.people [data-portrait="cap"]')).toHaveCount(1);
});

test("一括貼り付けで行ごとにアイコンを保持し、途中の欄を外してもずれない", async ({ page }) => {
  await page.goto("/?new=1");
  await chooseIcon(page, 2);
  await page.getByRole("button", { name: "緑のニット帽" }).click();
  await page.getByLabel("1人目のニックネーム").evaluate((el) => {
    const data = new DataTransfer();
    data.setData("text/plain", "みな、あおい、ゆい");
    el.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }),
    );
  });
  await expect(page.getByLabel("2人目のニックネーム")).toHaveValue("あおい");
  await page.getByRole("button", { name: "1人目の欄を外す" }).click();
  await expect(page.getByLabel("1人目のニックネーム")).toHaveValue("あおい");
  await expect(page.getByRole("button", { name: /1人目のアイコン.*ニット帽/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /2人目のアイコン.*頭文字/ })).toHaveCount(1);
});

test("以前のグループに写真付きで途中参加し、キャンセル後も元のアイコンと割り勘を維持する", async ({
  page,
  request,
}) => {
  const { group } = await (
    await request.post("/api/groups", {
      data: {
        title: "週末の旅行",
        members: [
          { id: "a", name: "そら" },
          { id: "b", name: "なつ" },
        ],
        shares: { a: 50, b: 50 },
      },
    })
  ).json();
  const path = "/api/groups/" + group.id;
  await page.goto("/g/" + group.id);
  const actions = page.getByRole("group", { name: "日程と立て替えの追加" });
  await actions.getByRole("button", { name: "立て替えを追加" }).click();
  await page.getByLabel("何に使った？").fill("電車代");
  await page.getByLabel("金額（円）").fill("800");
  await page.getByRole("button", { name: "立て替えを保存" }).click();
  await expect(page.locator(".plan-bottom")).toContainText("400");
  await page.getByRole("button", { name: /メンバー/ }).click();
  await page.getByRole("button", { name: "メンバーを追加" }).click();
  await page.getByLabel("ニックネーム").fill("りん");
  await chooseIcon(page, 3);
  const jpeg = await page
    .getByRole("button", { name: "赤いキャップ" })
    .screenshot({ type: "jpeg", animations: "disabled" });
  await pick(page, { name: "example.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await page.getByRole("button", { name: "この画像を使う" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "メンバーを追加" }).click();
  const row = page.locator(".balance-row").filter({ hasText: "りん" });
  await expect(row.locator(".photo-image")).toHaveCount(1);
  await expect(row).toContainText("精算なし");
  const before = (await (await request.get(path)).json()).group;
  const firstURL = path + "/avatars/" + before.members[2].icon.photoId;
  await page.getByRole("button", { name: "りんを編集" }).click();
  await chooseIcon(page, 3);
  await pick(page, "public/friends.webp");
  await page.getByRole("button", { name: "この画像を使う" }).click();
  await page.getByRole("button", { name: "キャンセル" }).click();
  expect((await (await request.get(path)).json()).group).toEqual(before);
  expect((await request.get(firstURL)).status()).toBe(200);
  await page.getByRole("button", { name: "りんを編集" }).click();
  await chooseIcon(page, 3);
  await pick(page, "public/friends.webp");
  await page.getByRole("button", { name: "この画像を使う" }).click();
  await page.getByRole("button", { name: "変更を保存" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const after = (await (await request.get(path)).json()).group;
  expect(after.expenses).toEqual(before.expenses);
  expect(after.shares).toEqual(before.shares);
  expect((await request.get(firstURL)).status()).toBe(404);
  expect((await request.get(path + "/avatars/" + after.members[2].icon.photoId)).status()).toBe(
    200,
  );
  await expect(page.locator(".plan-bottom")).toContainText("400");
});

test("上限の30人が画像を選んでもグループを保存できる", async ({ request }) => {
  const members = Array.from({ length: 30 }, (_, i) => ({
    id: "m" + i,
    name: "旅人" + i,
    icon: { pixels: "A".repeat(pixelLength) },
  }));
  const r = await request.post("/api/groups", {
    data: {
      title: "合宿",
      members,
      shares: Object.fromEntries(members.map((m) => [m.id, 100 / 30])),
    },
  });
  expect(r.status()).toBe(201);
  const { group } = await r.json();
  const ids = group.members.map((m: { icon: { photoId: string } }) => m.icon.photoId);
  expect(new Set(ids).size).toBe(30);
  expect((await request.get("/api/groups/" + group.id + "/avatars/" + ids[29])).status()).toBe(200);
});

test("画像は現在のグループとメンバーに限定し、無効な画像を保存せず同時編集を拒否する", async ({
  request,
}) => {
  const trip = exampleTrip();
  const init = await request.post("/api/groups", { data: trip });
  const { group } = await init.json();
  const { group: other } = await (await request.post("/api/groups", { data: trip })).json();
  const path = "/api/groups/" + group.id;
  const another = "/api/groups/" + other.id;
  function change(icon: unknown) {
    return {
      version: 1,
      group: { ...group, members: [{ ...group.members[0], icon }, ...group.members.slice(1)] },
    };
  }
  for (const invalid of [
    { pixels: "bad" },
    "data:image/svg+xml,invalid",
    { photoId: crypto.randomUUID() },
  ]) {
    expect((await request.put(path, { data: change(invalid) })).status()).toBe(400);
  }
  const results = await Promise.all(
    ["A", "B"].map((c) => request.put(path, { data: change({ pixels: c.repeat(pixelLength) }) })),
  );
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
  const { group: winner } = await results.find((r) => r.ok())!.json();
  const icon = winner.members[0].icon;
  const suffix = "/avatars/" + icon.photoId;
  expect((await request.get(path + suffix)).status()).toBe(200);
  expect((await request.get(another + suffix)).status()).toBe(404);
  expect((await request.put(another, { data: change(icon) })).status()).toBe(400);
  expect((await request.post("/api/groups", { data: winner })).status()).toBe(400);
  expect(
    (
      await request.put(path, {
        data: {
          version: 2,
          group: {
            ...winner,
            members: [winner.members[0], { ...winner.members[1], icon }, winner.members[2]],
          },
        },
      })
    ).status(),
  ).toBe(400);
  expect((await request.get(path + suffix)).status()).toBe(200);
});
