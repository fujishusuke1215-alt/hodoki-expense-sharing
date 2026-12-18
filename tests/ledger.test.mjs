import assert from "node:assert/strict";
import { test } from "node:test";
import {
  amountByPercent,
  calculateLedger,
  equalShares,
  expenseAllocations,
  settlementNote,
  toPercentages,
} from "../lib/splits.ts";
import { exampleTrip } from "../lib/sample.ts";
import {
  addMember,
  removeMember,
  removeActivity,
  setDefault,
  updateRow,
} from "../lib/group-changes.ts";

const { members } = exampleTrip();
const ids = members.map((m) => m.id);
const sum = (values) => values.reduce((a, b) => a + b, 0);
const party = { id: "new", name: "いち" };

test("3万円を3人で割っても、初めの人の負担だけが増えない", () => {
  assert.deepEqual(amountByPercent(30000, equalShares(ids), members), {
    haru: 10000,
    sota: 10000,
    mio: 10000,
  });
});

test("以前の明示的な33.34%はそのまま使う", () => {
  assert.deepEqual(amountByPercent(30000, { haru: 33.34, sota: 33.33, mio: 33.33 }, members), {
    haru: 10002,
    sota: 9999,
    mio: 9999,
  });
});

test("剰余の大きい人から1円ずつ配り、同点ならメンバーの登録順を使う", () => {
  assert.deepEqual(amountByPercent(7, { mio: 50, sota: 25, haru: 25 }, members), {
    haru: 2,
    sota: 2,
    mio: 3,
  });
  assert.deepEqual(amountByPercent(2, equalShares([...ids].reverse()), members), {
    haru: 1,
    sota: 1,
    mio: 0,
  });
  assert.deepEqual(amountByPercent(1001, equalShares(ids, ["mio", "haru"]), members), {
    haru: 501,
    sota: 0,
    mio: 500,
  });
  assert.throws(() => equalShares(ids, []));
});

test("2〜30人、1円から1億円まで、均等割りは差が最大1円で合計が一致する", () => {
  for (let n = 2; n <= 30; n++) {
    const people = Array.from({ length: n }, (_, i) => ({ id: "p" + i, name: "仮" + i }));
    const even = equalShares(people.map((m) => m.id));
    for (const amount of [1, 2, n - 1, n, n + 1, 12345, 99999999, 100000000]) {
      const shares = Object.values(amountByPercent(amount, even, people));
      assert.equal(sum(shares), amount);
      assert.ok(Math.max(...shares) - Math.min(...shares) <= 1);
    }
  }
});

test("鎌倉の例は3人のランチ・電車、2人のカフェを別々に計算する", () => {
  const group = exampleTrip();
  const ledger = calculateLedger(group);
  assert.equal(ledger.total, 10200);
  assert.deepEqual(
    ledger.balances.map((b) => [b.paid, b.owed, b.net]),
    [
      [6600, 3600, 3000],
      [2400, 3000, -600],
      [1200, 3600, -2400],
    ],
  );
  assert.deepEqual(
    ledger.settlements.map((s) => [s.from.id, s.to.id, s.amount]),
    [
      ["mio", "haru", 2400],
      ["sota", "haru", 600],
    ],
  );
  assert.deepEqual(
    calculateLedger(exampleTrip(false)).balances.map((b) => b.net),
    [3200, -1000, -2200],
  );
  assert.match(settlementNote(group.title, ledger), /みお → はる.+2,400/);
  assert.doesNotMatch(settlementNote(group.title, ledger), /\/g\//);
});

test("一部を返した後も支出は増えず、返しすぎると受け取り側になる", () => {
  const group = exampleTrip();
  const p = { fromId: "mio", toId: "haru", amount: 1000, id: "cash", note: "", date: "2026-06-14" };
  group.repayments = [p];
  const ledger = calculateLedger(group);
  assert.equal(ledger.outstanding, 2000);
  assert.equal(ledger.total, 10200);
  group.repayments = updateRow(group.repayments, { ...p, amount: 3000 });
  assert.equal(group.repayments.length, 1);
  assert.deepEqual(
    calculateLedger(group).balances.map((b) => b.net),
    [0, -600, 600],
  );
});

test("途中で参加した人は追加前の明細を固定でき、参加者指定の明細は再配分しない", () => {
  const group = exampleTrip();
  const kept = addMember(group, party, true);
  assert.deepEqual(
    calculateLedger(kept).balances.map((b) => b.net),
    [3000, -600, -2400, 0],
  );
  assert.deepEqual(Object.values(kept.shares), [25, 25, 25, 25]);
  const revised = addMember(group, party, false);
  assert.equal(calculateLedger(revised).balances[3].owed, 2250);
  assert.equal(revised.expenses[2].shares.new, 0);
  assert.equal(group.members.length, 3);
  assert.deepEqual(calculateLedger(removeMember(kept, party.id)), calculateLedger(group));
  assert.throws(() => removeMember(group, "mio"));
});

test("設定の変更は適用範囲を選べる。個別の割合・支払日は保つ", () => {
  const group = exampleTrip();
  assert.equal(setDefault(group, { ...group.shares }, true), group);
  const weights = { haru: 40, sota: 40, mio: 20 };
  const kept = setDefault(group, weights, true);
  const revised = setDefault(group, weights, false);
  assert.deepEqual(calculateLedger(kept), calculateLedger(group));
  assert.deepEqual(
    calculateLedger(revised).balances.map((b) => b.owed),
    [4200, 3600, 2400],
  );
  assert.deepEqual(expenseAllocations(revised.expenses[2], revised), {
    haru: 600,
    sota: 0,
    mio: 600,
  });
  const without = removeActivity(group, "outing");
  assert.deepEqual(calculateLedger(without), calculateLedger(group));
  assert.equal(without.expenses[0].date, "2026-06-13");
  assert.ok(without.expenses.every((e) => e.eventId === null));
});

test("複数の債権者・債務者がいても全残高を相殺し、精算案をすべて記録すると残り0円", () => {
  // Reproducible varied inputs with ties, zero shares, subsets and prior transfers.
  let state = 11;
  const next = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % n;
  };
  for (let i = 0; i < 120; i++) {
    const count = 2 + next(29);
    const members = Array.from({ length: count }, (_, k) => ({ id: "m" + k, name: "仮" + k }));
    const ids = members.map((m) => m.id);
    const shares = toPercentages(
      Object.fromEntries(ids.map((id, i) => [id, i === 0 ? 1 : next(100)])),
      members,
    );
    const expenses = Array.from({ length: 30 }, (_, n) => ({
      payerId: ids[next(count)],
      amount: 1 + next(100000000),
      shares: n % 3 === 0 ? equalShares(ids, ids.slice(next(count))) : null,
    }));
    const repayments = [{ fromId: ids[0], toId: ids[1], amount: next(99999) + 1 }];
    const group = { members, shares, expenses, repayments };
    const { balances, settlements, total, outstanding } = calculateLedger(group);
    assert.equal(sum(balances.map((b) => b.net)), 0);
    assert.equal(sum(balances.map((b) => b.owed)), total);
    assert.equal(outstanding, sum(balances.map((b) => Math.max(0, b.net))));
    assert.ok(settlements.length < count);
    for (const s of settlements) {
      assert.notEqual(s.from.id, s.to.id);
      assert.ok(Number.isInteger(s.amount) && s.amount > 0);
      repayments.push({ fromId: s.from.id, toId: s.to.id, amount: s.amount });
    }
    assert.equal(calculateLedger(group).outstanding, 0);
  }
});
