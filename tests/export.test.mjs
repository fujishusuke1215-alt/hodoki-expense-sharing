import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { buildDownload } from "../lib/export-files.ts";
import { exportPlan, reportRows } from "../lib/export-ledger.ts";
import { prepareImport } from "../lib/import-ledger.ts";
import { exampleTrip } from "../lib/sample.ts";
import { equalShares } from "../lib/splits.ts";

const stamp = { at: "2026-12-31T15:00:00.012Z", demo: false };
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const decode = (bytes) => Buffer.from(bytes).toString("utf8");
const paid = {
  id: "p1",
  date: "2026-06-14",
  fromId: "mio",
  toId: "haru",
  amount: 1000,
  note: "一部返した",
};

function sample() {
  const group = structuredClone(exampleTrip());
  group.id = "private-link-not-for-export";
  group.updatedAt = "2026-12-31T14:59:59.999Z";
  group.version = 17;
  return group;
}

function rows(plan, kind) {
  const [headers, ...data] = Array.from(reportRows(plan, kind));
  assert.equal(new Set(headers).size, headers.length);
  assert.equal(data.length, plan.files.find((f) => f.id === kind).count);
  return data.map((line) => {
    assert.equal(line.length, headers.length);
    return Object.fromEntries(headers.map((key, i) => [key, line[i]]));
  });
}

test("支払いごとに1行、対象外と0円を区別し、指定割合と実際の端数加算を残す", () => {
  const group = sample();
  const first = group.expenses[0];
  group.expenses = [
    { ...first, id: "a", amount: 1, shares: equalShares(["haru", "sota", "mio"], ["haru", "mio"]) },
    { ...first, id: "b", amount: 7, shares: { haru: 25, sota: 25, mio: 50 } },
  ];
  const plan = exportPlan(group, "all");
  const items = rows(plan, "expenses");
  assert.equal(items.length, 2);
  assert.equal(items[0]["負担額（円）｜そうた"], "");
  assert.equal(items[0]["負担額（円）｜みお"], 0);
  assert.equal(items[0]["負担額（円）｜はる"], 1);
  assert.equal(items[1]["立て替え額（円）"], 7);
  const parts = rows(plan, "shares");
  assert.deepEqual(
    parts.map((r) => r["負担額（円）"]),
    [1, 0, 0, 2, 2, 3],
  );
  assert.deepEqual(
    parts.map((r) => r["うち端数加算（円）"]),
    [1, 0, 0, 1, 1, 0],
  );
  assert.deepEqual(
    parts.map((r) => r["指定割合（%）"]),
    ["", "", "", 25, 25, 50],
  );
  assert.deepEqual(
    parts.map((r) => r.負担区分),
    ["対象", "対象外", "対象", "対象", "対象", "対象"],
  );
  assert.deepEqual(
    parts.map((r) => r.明細ID),
    ["a", "a", "a", "b", "b", "b"],
  );
});

test("取込時に分散した1円を振り直さず、支払日・日程の代表日・支払者を残す", () => {
  const item = { payer: "もも", title: "立て替え", amount: 101, participants: ["あさ", "よる"] };
  const { group } = prepareImport([
    { ...item, date: "2026-10-29" },
    { ...item, title: "精算", date: "2026-10-03" },
  ]);
  const plan = exportPlan(group, "all");
  const part = rows(plan, "shares");
  const items = rows(plan, "expenses");
  assert.deepEqual(
    items.map((r) => r.支払日),
    ["2026-10-03", "2026-10-29"],
  );
  assert.ok(
    items.every(
      (r) =>
        r.日程の代表日 === "2026-10-29" &&
        r.日程名 === "Walicaの履歴" &&
        r["負担額（円）｜もも"] === "",
    ),
  );
  for (const e of group.expenses) {
    const one = part.filter((p) => p.明細ID === e.id);
    assert.equal(
      one.reduce((n, p) => n + p["負担額（円）"], 0),
      101,
    );
    assert.equal(one.find((p) => p["うち端数加算（円）"] === 1).メンバーID, e.remainderTo[0]);
  }
  assert.deepEqual(
    rows(plan, "balances").map((r) => r["残高（円）"]),
    [-101, -101, 202],
  );
  assert.equal(rows(plan, "repayments").length, 0);
});

test("精算履歴、個人収支、計算上の精算案を分離し完済後は案だけが消える", () => {
  const group = sample();
  group.repayments = [paid];
  const plan = exportPlan(group, "all");
  assert.equal(plan.total, 10200);
  const history = rows(plan, "repayments");
  assert.equal(history[0].精算記録ID, paid.id);
  assert.equal(history[0].返した人, "みお");
  assert.equal(history[0].受け取った人, "はる");
  assert.equal(history[0].メモ, "一部返した");
  const balances = rows(plan, "balances");
  assert.deepEqual(
    balances.map((r) => r["残高（円）"]),
    [2000, -600, -1400],
  );
  assert.equal(balances[0]["受け取った額（円）"], 1000);
  assert.equal(balances[2]["返した額（円）"], 1000);
  assert.deepEqual(
    rows(plan, "suggestions").map((r) => [r.区分, r.返す人, r.受け取る人, r["予定額（円）"]]),
    [
      ["精算案（未精算）", "みお", "はる", 1400],
      ["精算案（未精算）", "そうた", "はる", 600],
    ],
  );
  group.repayments.push(
    { ...paid, id: "p2", amount: 1400 },
    { ...paid, id: "p3", fromId: "sota", amount: 600 },
  );
  const done = exportPlan(group, "all");
  assert.equal(rows(done, "repayments").length, 3);
  assert.deepEqual(rows(done, "suggestions"), []);
  assert.ok(rows(done, "balances").every((r) => r["残高（円）"] === 0));
});

test("同名の日程をIDで区別し、日程を絞ったZIPには別日程・日程なし・返済を含めない", async () => {
  const group = sample();
  group.activities.push({ ...group.activities[0], id: "other" });
  group.expenses[0].eventId = "other";
  group.expenses[2].eventId = null;
  group.repayments = [paid];
  const plan = exportPlan(group, "outing");
  assert.equal(plan.ledger, null);
  assert.equal(plan.total, 2400);
  assert.deepEqual(
    plan.files.map((f) => f.id),
    ["expenses", "shares"],
  );
  const archive = unzipSync((await buildDownload(plan, "zip", stamp)).data);
  assert.equal(Object.keys(archive).length, 4);
  const all = Object.values(archive).map(decode).join("\n");
  assert.match(all, /電車の切符/);
  assert.doesNotMatch(all, /海辺のランチ|カフェ|一部返した/);
  await assert.rejects(buildDownload(plan, "balances", stamp), /この日程/);
  assert.deepEqual(
    rows(exportPlan(group, "none"), "expenses").map((r) => [r.品目, r.日程名, r.日程の代表日]),
    [["カフェ", "日程なし", ""]],
  );
  assert.throws(() => exportPlan(group, "gone"), /日程/);
});

test("ZIPと個別CSVの内容・日本時間・BOM・各SHA-256が一致し、編集リンクや画像情報を含めない", async () => {
  const group = sample();
  group.members[0].icon = { photoId: "private-photo" };
  group.members[1].icon = { pixels: "private-pixels" };
  const original = structuredClone(group);
  const plan = exportPlan(group, "all");
  const output = await buildDownload(plan, "zip", stamp);
  assert.match(output.name, /v17_20270101-000000\.zip$/);
  assert.equal(output.checksum, hash(output.data));
  const archive = unzipSync(output.data);
  const sums = decode(archive["SHA256SUMS.txt"]).trim().split("\n");
  assert.equal(sums.length, 6);
  for (const text of sums) {
    const [sum, name] = text.split("  ");
    assert.equal(hash(archive[name]), sum);
  }
  assert.equal(Object.keys(archive).length, 7);
  for (const file of plan.files) {
    const single = await buildDownload(plan, file.id, stamp);
    assert.equal(single.checksum, hash(archive[file.file]));
    const csv = decode(archive[file.file]);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.endsWith("\r\n"));
    assert.doesNotMatch(csv, /(?<!\r)\n|\r(?!\n)/);
    if (file.count) {
      assert.match(csv, /2026-12-31 23:59:59\.999/);
      assert.match(csv, /2027-01-01 00:00:00\.012/);
      assert.match(csv, /Hodoki 共有グループ/);
    } else assert.equal(csv.split("\r\n").length, 2);
  }
  assert.doesNotMatch(
    Object.values(archive).map(decode).join(""),
    /private-|\/g\/|\/avatars\/|\/api\/groups/,
  );
  assert.deepEqual(group, original);
});

test("グループの照合番号は改名後も同じで、同名の別グループとは異なる", async () => {
  const group = sample();
  group.createdAt = "2026-05-01T15:40:12.012Z";
  const reference = async (source) => {
    const { data } = await buildDownload(exportPlan(source, "all"), "zip", stamp);
    const files = unzipSync(data);
    const guide = decode(files["00_記録の見方.txt"]);
    const code = guide.match(/グループ照合番号　(H-[a-f0-9]{20})/u)?.[1];
    assert.ok(code);
    assert.ok(!guide.includes(source.id));
    assert.ok(guide.includes("2026-05-02 00:40:12.012"));
    for (const name of ["01_立て替え明細.csv", "02_負担内訳.csv", "04_メンバー別収支.csv"])
      assert.ok(decode(files[name]).includes(code));
    return code;
  };
  const code = await reference(group);
  assert.equal(await reference({ ...group, title: "改名後", version: 18 }), code);
  assert.notEqual(await reference({ ...group, id: "second-private-id" }), code);
});

test("日本語・改行・カンマ・引用符を保持し、危険な先頭文字を文字列扱いにして負の残高は数値で残す", async () => {
  const group = sample();
  group.title = "@会計/:?*";
  group.members[0].name = "＋名前";
  group.activities[0].title = "＝日程";
  group.expenses[0].title = ' 京都,"夕食"\n二次会';
  group.expenses[1].title = "  \u200B=1+1";
  group.expenses[2].title = "-品目";
  group.repayments = [{ ...paid, note: '\t+メモ,"現金"\r\n済' }];
  const plan = exportPlan(group, "all");
  const csv = await buildDownload(plan, "expenses", stamp);
  const text = decode(csv.data);
  for (const wanted of [
    '" 京都,""夕食""\r\n二次会"',
    '"\'＋名前"',
    '"\'＝日程"',
    '"\'  \u200B=1+1"',
    '"\'-品目"',
    '"\'@会計/:?*"',
  ]) {
    assert.ok(text.includes(wanted));
  }
  assert.doesNotMatch(csv.name, /[\\/:*?"<>|]/);
  assert.ok(
    decode((await buildDownload(plan, "repayments", stamp)).data).includes(
      '"\'\t+メモ,""現金""\r\n済"',
    ),
  );
  assert.ok(decode((await buildDownload(plan, "balances", stamp)).data).includes(',-1400,"返す"'));
});

test("空の範囲を出力せず、立て替えがなくても返済がある場合は履歴を残す", async () => {
  const group = { ...sample(), expenses: [] };
  await assert.rejects(buildDownload(exportPlan(group, "all"), "zip", stamp), /出力する記録/);
  group.repayments = [paid];
  assert.equal(rows(exportPlan(group, "all"), "repayments").length, 1);
  assert.equal(exportPlan(group, "outing").empty, true);
});

test("30人・500件・精算1万件でもすべての行が入り、精算一覧の表示上限に依存しない", async () => {
  const group = sample();
  group.members = Array.from({ length: 30 }, (_, i) => ({ id: "n" + i, name: "幹事" + i }));
  group.shares = equalShares(group.members.map((m) => m.id));
  group.expenses = Array.from({ length: 500 }, (_, i) => ({
    ...group.expenses[0],
    payerId: "n0",
    id: "e" + i,
    amount: 100000000,
  }));
  group.repayments = Array.from({ length: 10000 }, (_, i) => ({
    ...paid,
    fromId: "n1",
    toId: "n0",
    id: "p" + i,
    amount: 100000000,
  }));
  const plan = exportPlan(group, "all");
  assert.equal(plan.total, 50000000000);
  const zipped = unzipSync((await buildDownload(plan, "zip", stamp)).data);
  assert.equal(decode(zipped["02_負担内訳.csv"]).split("\r\n").length, 15002);
  assert.equal(decode(zipped["03_精算履歴.csv"]).split("\r\n").length, 10002);
  assert.equal(
    rows(plan, "balances").reduce((sum, r) => sum + r["残高（円）"], 0),
    0,
  );
});
