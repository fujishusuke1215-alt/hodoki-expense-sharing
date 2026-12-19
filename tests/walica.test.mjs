import { test } from "node:test";
import assert from "node:assert/strict";
import { exampleCsv, parseWalicaCsv, readWalicaFile } from "../lib/walica-csv.ts";
import { prepareImport } from "../lib/import-ledger.ts";
import { allocateRemainders } from "../lib/import-rounding.ts";
import { calculateLedger, expenseAllocations, keptRemainder } from "../lib/splits.ts";
import { changeInput, importInput } from "../lib/group-input.ts";
import { addMember, removeMember, setDefault } from "../lib/group-changes.ts";
import { exampleTrip } from "../lib/sample.ts";

const header = "登録日,品目名,通貨,金額,払った人,借りている人\n";
const one = '2026/06/01,"軽食",JPY,101,"あお","あお/そら"';
const two = '2026/06/02,"昼食",JPY,201,"そら","あお/そら"';
const pair = header + one + "\n" + two;
const example = () => {
  const preview = prepareImport(parseWalicaCsv(pair));
  preview.group.title = "夏合宿";
  return preview.group;
};

test("Walicaの6列を読み、日付・立て替えた人・負担する人を日程と分けて残す", () => {
  const records = parseWalicaCsv(
    "\uFEFF" + header + one + '\r\n2026-6-5,"お茶, ""大""",JPY,"1,234",そら,あお\r\n',
  );
  const { group, first, activity, ledger } = prepareImport(records);
  assert.deepEqual(records[1], {
    date: "2026-06-05",
    title: 'お茶, "大"',
    amount: 1234,
    payer: "そら",
    participants: ["あお"],
  });
  assert.equal(first, "2026-06-01");
  assert.equal(activity.date, "2026-06-05");
  assert.equal(activity.title, "Walicaの履歴");
  assert.equal(group.activities.length, 1);
  assert.equal(group.expenses[0].date, "2026-06-01");
  assert.equal(group.expenses[1].payerId, group.members[1].id);
  assert.ok(group.expenses.every((e) => e.eventId === activity.id));
  assert.equal(ledger.total, 1335);
  assert.deepEqual(
    ledger.balances.map((m) => m.net),
    [-1184, 1184],
  );
  assert.equal(group.repayments.length, 0);
});

test("記入例、列の並べ替え、改行を含む品目名、UTF-8とShift_JIS", async () => {
  const file = (v) => new File([v], "Payments.CSV");
  assert.equal(prepareImport(await readWalicaFile(file(exampleCsv))).ledger.total, 10200);
  const other =
    '品目名,金額,払った人,通貨,登録日,借りている人\r\n"合宿\n食事",400,A,JPY,2024/2/29,A/B';
  assert.equal(parseWalicaCsv(other)[0].title, "合宿\n食事");
  const sjisHeader = Buffer.from(
    "936f985e93fa2c956996da96bc2c92ca89dd2c8be08a7a2c95a582c182bd906c2c8ed882e882c482a282e9906c0a",
    "hex",
  );
  const sjis = Buffer.concat([sjisHeader, Buffer.from("2026/06/10,Tea,JPY,500,A,A/B")]);
  assert.equal((await readWalicaFile(file(sjis)))[0].amount, 500);
  await assert.rejects(readWalicaFile(file("a".repeat(1000001))), /1MB/);
  await assert.rejects(readWalicaFile(new File([pair], "foo.txt")), /csv/);
  await assert.rejects(readWalicaFile(file(new Uint8Array([0x81]))), /文字/);
});

test("欠けた行や不正な内容を黙って除外せず、エラーの行を示す", () => {
  for (const [row, reason] of [
    ["2026-02-29,お茶,JPY,101,A,A/B", /登録日/],
    ["2026-04-02,お茶,USD,101,A,A/B", /日本円/],
    ["2026-04-02,お茶,JPY,10.1,A,A/B", /整数/],
    ["2026-04-02,お茶,JPY,0,A,A/B", /整数/],
    ["2026-04-02,お茶,JPY,1,A/B,A/B", /払った人/],
    ["2026-04-02,お茶,JPY,1,,A/B", /払った人/],
    ["2026-04-02,お茶,JPY,1,A,A/B/A", /複数/],
    ["2026-04-02,お茶,JPY,1,A,a/B", /表記/],
    ["2026-04-02,お茶,JPY,1,A,A//B", /借りている人/],
    ["2026-04-02,お茶,JPY,1,A", /6列/],
    ["2026-04-02,お茶,JPY,10,100,A,A/B", /列が多/],
    ['2026-04-02,"お茶,JPY,1,A,A/B', /引用符/],
    ['2026-04-02,"お茶"x,JPY,1,A,A/B', /引用符/],
    ['2026-04-02,お"茶,JPY,1,A,A/B', /引用符/],
  ]) {
    assert.throws(
      () => parseWalicaCsv(header + one + "\n" + row),
      (e) => /^3行目/.test(e.message) && reason.test(e.message),
      row,
    );
  }
  assert.throws(() => parseWalicaCsv("x,y,z\n" + one), /見出し/);
  assert.throws(() => parseWalicaCsv(header), /立て替えがありません/);
  assert.throws(() => parseWalicaCsv(header + Array(501).fill(one).join("\n")), /500件/);
  assert.throws(
    () =>
      parseWalicaCsv(
        header + "2025/11/1,本,JPY,50,A," + Array.from({ length: 31 }, (_, i) => "p" + i).join("/"),
      ),
    /30人/,
  );
  assert.throws(() => prepareImport(parseWalicaCsv(header + "2026/01/01,本,JPY,50,A,A")), /2人/);
});

test("端数をファイル全体で配り、保存・編集プレビュー・名前の変更で同じ負担を保つ", () => {
  const group = example();
  const { members, expenses } = group;
  const [a, b] = members;
  assert.deepEqual(
    calculateLedger(group).balances.map((row) => row.owed),
    [151, 151],
  );
  assert.deepEqual(
    expenses.map((item) => expenseAllocations(item, group)[a.id]),
    [51, 100],
  );
  assert.deepEqual(expenses[1].remainderTo, [b.id]);
  assert.deepEqual(keptRemainder(expenses[1], 201, { ...expenses[1].shares }), [b.id]);
  assert.equal(keptRemainder(expenses[1], 203, expenses[1].shares), undefined);
  assert.equal(keptRemainder(expenses[1], 201, null), undefined);
  const changed = setDefault(group, { [a.id]: 10, [b.id]: 90 }, false);
  const added = addMember(changed, { id: "c", name: "追加" }, true);
  assert.deepEqual(
    calculateLedger(added).balances.map((m) => m.owed),
    [151, 151, 0],
  );
  assert.deepEqual(calculateLedger(removeMember(added, "c")), calculateLedger(group));
  const onePayer = { ...group, expenses: expenses.map((e) => ({ ...e, payerId: a.id })) };
  const without = removeMember(addMember(onePayer, { id: "c", name: "追加" }, true), b.id);
  assert.equal(calculateLedger(without).balances[0].owed, 302);
  assert.ok(changeInput.safeParse({ version: 1, group: without }).success);
});

test("端数の大きい順に整数化する。参加者が交わらない明細に余りを移さない", () => {
  const group = prepareImport(
    parseWalicaCsv(
      header +
        [
          "2026/2/1,お茶,JPY,502,A,A/B/C",
          "2026/2/2,ごはん,JPY,301,A,A/C",
          "2026/2/3,お菓子,JPY,101,D,D/E",
          "2026/2/4,本,JPY,300,A,B",
        ].join("\n"),
    ),
  ).group;
  assert.deepEqual(
    calculateLedger(group).balances.map((e) => e.owed),
    [318, 467, 318, 51, 50],
  );
  const assignments = allocateRemainders(
    [
      { amount: 1, participants: ["a", "b"] },
      { amount: 1, participants: ["c", "d"] },
    ],
    ["a", "b", "c", "d"],
  );
  assert.deepEqual(assignments, [["a"], ["c"]]);
});

test("500件・30人を含むさまざまなCSVで各行の合計と1人ごとの端数が一致する", () => {
  let seed = 44;
  function next(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  for (let n = 2; n <= 30; n++) {
    const ids = Array.from({ length: n }, (_, i) => "p" + i);
    const rows = Array.from({ length: n === 30 ? 500 : 64 }, () => {
      const participants = ids.filter(() => next(7) < 4);
      if (!participants.length) participants.push(ids[0]);
      return { amount: 1 + next(100000000), participants };
    });
    const out = allocateRemainders(rows, ids);
    const debt = new Map(ids.map((id) => [id, 0]));
    rows.forEach(({ amount, participants }, i) => {
      const extra = out[i] ?? [];
      assert.equal(extra.length, amount % participants.length);
      assert.equal(extra.length, new Set(extra).size);
      assert.ok(extra.every((id) => participants.includes(id)));
      for (const id of participants)
        debt.set(
          id,
          debt.get(id) + extra.includes(id) - (amount % participants.length) / participants.length,
        );
    });
    for (const difference of debt.values()) assert.ok(Math.abs(difference) < 1);
  }
});

test("既存グループの追加は過去の立て替え・画像・返済を保持し、同じ行の再取込を止める", () => {
  const current = exampleTrip();
  current.repayments.push({
    id: "sent",
    date: "2026-06-15",
    note: "一部",
    fromId: "mio",
    toId: "haru",
    amount: 100,
  });
  const initial = structuredClone(current);
  const rows = parseWalicaCsv(header + "2026/06/22,入場料,JPY,1099,はる,はる/よる");
  const preview = prepareImport(rows, current);
  assert.deepEqual(current, initial);
  assert.equal(preview.newMembers.length, 1);
  assert.equal(preview.group.members[0].icon, initial.members[0].icon);
  assert.deepEqual(preview.group.repayments, initial.repayments);
  assert.equal(preview.group.activities.length, 2);
  assert.equal(preview.group.expenses[0].shares[preview.newMembers[0].id], 0);
  assert.equal(preview.ledger.total, 11299);
  assert.ok(changeInput.safeParse({ version: 1, group: preview.group }).success);
  assert.throws(() => prepareImport(rows, preview.group), /二重計上/);
  assert.equal(prepareImport([...rows, ...rows], current).repeated, 1);
});

test("APIで存在しない負担者への加算、二重の端数、日程・精算・画像の混入を拒否", () => {
  const group = example();
  const valid = (changes) =>
    importInput.safeParse({ id: group.id, group: { ...group, ...changes } }).success;
  const [a, b] = group.members;
  const expense = group.expenses[0];
  assert.ok(valid({}));
  for (const invalid of [
    { activities: [] },
    { expenses: [] },
    { members: [a, { ...b, icon: "cap" }] },
    { members: [a, { ...b, name: a.name }] },
    { repayments: [{ id: "one", fromId: a.id, toId: b.id, amount: 1, date: "2026-06-30" }] },
    ...[
      { eventId: null },
      { remainderTo: ["outside"] },
      { remainderTo: [] },
      { remainderTo: [b.id, b.id] },
      { shares: null },
      { shares: { [a.id]: 75, [b.id]: 25 } },
    ].map((edit) => ({ expenses: [{ ...expense, ...edit }] })),
  ])
    assert.equal(valid(invalid), false);
});
