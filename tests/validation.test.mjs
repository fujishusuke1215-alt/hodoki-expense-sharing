import assert from "node:assert/strict";
import { test } from "node:test";
import { isDay, parseYen, parsePercent } from "../lib/forms.ts";
import { creationInput, changeInput } from "../lib/group-input.ts";
import { exampleTrip } from "../lib/sample.ts";
import { pixelLength, portraits } from "../lib/avatars.ts";

test("全角・カンマ区切りと円の記号を扱い、誤入力を別の金額に変換しない", () => {
  for (const v of ["1,234", "￥１，２３４", "１２３４円", "  ¥1,234  ", "1234"])
    assert.equal(parseYen(v), 1234);
  for (const v of ["", "0", "1,23", "2.5", "-12", "+3", "1e3", "0x10", "100000001", "¥1 234"])
    assert.equal(parseYen(v), null);
  assert.equal(parseYen("100,000,000"), 100000000);
});

test("割合は0.01%単位、空欄と0%を区別", () => {
  assert.equal(parsePercent("０．０１"), 1);
  assert.equal(parsePercent("33.33"), 3333);
  assert.equal(parsePercent("100"), 10000);
  assert.equal(parsePercent("0"), 0);
  for (const item of ["-1", "100.01", "1.234", "", "1e1", "Infinity"])
    assert.equal(parsePercent(item), null);
});

test("実在する暦日だけを受け付ける", () => {
  assert.ok(isDay("2024-02-29"));
  for (const v of [
    "2025-02-29",
    "2026-06-31",
    "2026-01-00",
    "2026-13-02",
    "0000-01-01",
    "2026-6-1",
    "2026-12-01T00:00:00Z",
  ])
    assert.equal(isDay(v), false);
});

test("新規作成で名前やIDの重複、割合と人数の不一致を拒否", () => {
  const group = exampleTrip();
  assert.deepEqual(Object.keys(creationInput.parse(group)), ["title", "members", "shares"]);
  for (const changes of [
    { title: "  " },
    { title: "あ".repeat(81) },
    { members: group.members.slice(0, 1) },
    { members: [group.members[0], group.members[0]] },
    { members: group.members.map((m) => ({ ...m, name: "同名" })) },
    {
      members: [
        { id: "a", name: "Ａ" },
        { id: "b", name: "a" },
      ],
      shares: { a: 50, b: 50 },
    },
    {
      members: [
        { id: "constructor", name: "一" },
        { id: "b", name: "二" },
      ],
      shares: { constructor: 50, b: 50 },
    },
    { shares: { haru: 50, sota: 50, other: 0 } },
    { shares: { haru: 50, sota: 51, mio: -1 } },
  ])
    assert.equal(creationInput.safeParse({ ...group, ...changes }).success, false);
});

test("アイコンは省略、既定の顔、所定サイズの画素だけを新規登録できる", () => {
  const trip = exampleTrip();
  const sample = (icon) => ({
    ...trip,
    members: trip.members.map((m) => ({ id: m.id, name: m.name, icon })),
  });
  for (const icon of [undefined, ...Object.keys(portraits), { pixels: "A".repeat(pixelLength) }]) {
    assert.ok(creationInput.safeParse(sample(icon)).success);
  }
  for (const icon of [
    "unknown",
    "https://invalid.example/face.jpg",
    "data:image/svg+xml;base64,AA",
    "constructor",
    null,
    { pixels: "A".repeat(pixelLength - 1) },
    { pixels: "A".repeat(pixelLength + 1) },
    { pixels: "!".repeat(pixelLength) },
    { pixels: "A".repeat(pixelLength), photoId: crypto.randomUUID() },
    { photoId: "abc" },
  ]) {
    assert.equal(creationInput.safeParse(sample(icon)).success, false);
    assert.equal(changeInput.safeParse({ version: 1, group: sample(icon) }).success, false);
  }
  assert.equal(creationInput.safeParse(sample({ photoId: crypto.randomUUID() })).success, false);
});

test("更新時はバージョンと完全な配列を要求する", () => {
  const group = exampleTrip();
  assert.ok(changeInput.safeParse({ version: 1, group }).success);
  for (const version of [null, "1", 1.1, 0, -1])
    assert.equal(changeInput.safeParse({ version, group }).success, false);
  for (const k of ["activities", "expenses", "repayments", "members", "shares"]) {
    assert.equal(
      changeInput.safeParse({ version: 1, group: { ...group, [k]: undefined } }).success,
      false,
    );
  }
});

test("各明細で文字列や真偽値を金額と解釈しない", () => {
  const group = exampleTrip();
  for (const amount of [null, true, "4000", 1.1, 0, -1, 100000001]) {
    assert.equal(
      changeInput.safeParse({
        version: 1,
        group: { ...group, expenses: [{ ...group.expenses[0], amount }] },
      }).success,
      false,
    );
  }
});
