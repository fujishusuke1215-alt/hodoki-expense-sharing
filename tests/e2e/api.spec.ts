import { test, expect, type APIRequestContext } from "@playwright/test";
import type { ExpenseGroup } from "../../lib/types";
import { exampleTrip } from "../../lib/sample";

async function create(request: APIRequestContext) {
  const { title, members, shares } = exampleTrip();
  const r = await request.post("/api/groups", { data: { title, members, shares } });
  expect(r.status()).toBe(201);
  return (await r.json()).group as ExpenseGroup;
}

test("共有データは新規作成ごとに分離し、グループの一覧は返さない", async ({ request }) => {
  const a = await create(request);
  const b = await create(request);
  expect(a.id).not.toBe(b.id);
  expect(a.version).toBe(1);
  expect(a.expenses).toEqual([]);
  const update = await request.put("/api/groups/" + a.id, {
    data: { version: a.version, group: exampleTrip() },
  });
  expect(update.status()).toBe(200);
  expect((await update.json()).group).toMatchObject({
    version: 2,
    id: a.id,
    createdAt: a.createdAt,
  });
  expect((await (await request.get("/api/groups/" + b.id)).json()).group.expenses).toHaveLength(0);
  expect([404, 405]).toContain((await request.get("/api/groups")).status());
  expect((await request.get("/api/groups/unknown")).status()).toBe(404);
});

test("同じ版への並行保存は1件だけ成功し、競合元に最新版を返す", async ({ request }) => {
  const group = await create(request);
  const path = "/api/groups/" + group.id;
  const results = await Promise.all(
    ["旅費", "交通費"].map((title) =>
      request.put(path, { data: { version: 1, group: { ...group, title } } }),
    ),
  );
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
  const winner = (await results.find((r) => r.ok())!.json()).group;
  const rejected = (await results.find((r) => !r.ok())!.json()).group;
  expect(winner).toEqual(rejected);
  expect(winner.version).toBe(2);
  expect((await (await request.get(path)).json()).group).toEqual(winner);
});

test("更新失敗時に立て替えや過去の精算記録を消さない", async ({ request }) => {
  const { id } = await create(request);
  const path = "/api/groups/" + id;
  const group = exampleTrip();
  group.repayments.push({
    id: "paid",
    fromId: "mio",
    toId: "haru",
    amount: 600,
    date: "2026-06-15",
    note: "一部返した",
  });
  expect((await request.put(path, { data: { version: 1, group } })).status()).toBe(200);
  for (const changed of [
    { activities: undefined },
    { repayments: undefined },
    { expenses: [group.expenses[0], group.expenses[0]] },
    { shares: { haru: 50, sota: 25, mio: 24.9999 } },
    { expenses: [{ ...group.expenses[0], date: "2026-02-30" }] },
    { expenses: [{ ...group.expenses[0], payerId: "removed" }] },
    { expenses: [{ ...group.expenses[0], eventId: "other" }] },
    { repayments: [{ ...group.repayments[0], toId: "mio" }] },
    { repayments: [{ ...group.repayments[0], amount: 1.5 }] },
  ]) {
    const response = await request.put(path, {
      data: { version: 2, group: { ...group, ...changed } },
    });
    expect(response.status()).toBe(400);
  }
  const saved = (await (await request.get(path)).json()).group;
  expect(saved).toMatchObject({
    version: 2,
    repayments: group.repayments,
    expenses: group.expenses,
  });
});

test("壊れたJSON・形式違い・容量超過を区別する", async ({ request }) => {
  const path = "/api/groups";
  const headers = { "content-type": "application/json" };
  expect((await request.post(path, { data: "{", headers })).status()).toBe(400);
  expect((await request.post(path, { data: "note" })).status()).toBe(415);
  const large = await request.post(path, { data: { title: "a".repeat(1_700_002) } });
  expect(large.status(), (await large.text()).slice(0, 350)).toBe(413);
});

test("共有画面とAPIはキャッシュ・検索登録・参照元の送信を抑止する", async ({ request }) => {
  const { id } = await create(request);
  for (const path of ["/g/" + id, "/api/groups/" + id, "/api/groups/unknown"]) {
    const response = await request.get(path);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
  }
});
