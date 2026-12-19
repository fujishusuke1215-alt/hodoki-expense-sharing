import { limits, sameName } from "./forms.ts";
import { addMember } from "./group-changes.ts";
import { allocateRemainders } from "./import-rounding.ts";
import { calculateLedger, equalShares } from "./splits.ts";
import type { Expense, ExpenseGroup, Member } from "./types";
import type { Payment } from "./walica-csv.ts";

export const defaultImportName = "Walicaの履歴";

function keyFor(item: Expense, group: ExpenseGroup) {
  const participants = Object.entries(item.shares ?? group.shares)
    .filter(([, value]) => value > 0)
    .map(([id]) => id)
    .sort();
  return JSON.stringify([item.date, item.title, item.amount, item.payerId, participants]);
}

// Resolve names only within this group. CSV rows have no durable person IDs.
// A preview has its own ID and stays local until the user confirms it.
export function prepareImport(payments: Payment[], current?: ExpenseGroup) {
  if (!payments.length) throw new Error("立て替えがありません。");
  if ((current?.expenses.length ?? 0) + payments.length > limits.expenses)
    throw new Error("取り込むとグループの上限（500件）を超えます。ファイルを分けてください。");
  if (current && current.activities.length >= limits.activities)
    throw new Error("日程は200件までです。新しいグループに取り込んでください。");

  const widest = payments.reduce((a, b) =>
    a.participants.length >= b.participants.length ? a : b,
  );
  const names = new Set([
    ...widest.participants,
    ...payments.flatMap((p) => [p.payer, ...p.participants]),
  ]);
  const newMembers: Member[] = [];
  for (const name of names) {
    const matches = current?.members.filter((m) => sameName(m.name, name)) ?? [];
    if (matches.length > 1 || (matches.length === 1 && matches[0].name !== name))
      throw new Error("既存のメンバーと区別できない名前があります。CSVの表記を確認してください。");
    // IDs are scoped to a group. Short local keys on a new ledger keep even
    // 500 splits among 30 people small enough for a later icon upload.
    if (!matches.length) {
      const id = current ? crypto.randomUUID() : "m" + (newMembers.length + 1);
      newMembers.push({ id, name });
    }
  }
  if ((current?.members.length ?? 0) + newMembers.length > limits.members)
    throw new Error("取り込むとグループの上限（30人）を超えます。");
  if (!current && newMembers.length < 2)
    throw new Error(
      "新しいグループには2人以上必要です。CSVに名前がない場合は、グループを作ってから取り込んでください。",
    );

  const base: ExpenseGroup = current
    ? newMembers.reduce((g, member) => addMember(g, member, true), current)
    : {
        id: crypto.randomUUID(),
        title: "",
        members: newMembers,
        shares: equalShares(newMembers.map((m) => m.id)),
        expenses: [],
        repayments: [],
        activities: [],
        version: 1,
      };
  const ids = base.members.map((m) => m.id);
  const byName = new Map(base.members.map((m) => [m.name, m.id]));
  const rows = payments.map((p) => ({
    ...p,
    participants: p.participants.map((name) => byName.get(name)!),
  }));
  const dates = rows.map((r) => r.date).sort();
  const activity = { id: crypto.randomUUID(), title: defaultImportName, date: dates.at(-1)! };
  const extras = allocateRemainders(rows, ids);
  const existing = new Set(base.expenses.map((item) => keyFor(item, base)));
  const seen = new Set<string>();
  let repeated = 0;
  const expenses = rows.map(({ date, title, amount, payer, participants }, index) => {
    const item: Expense = {
      id: crypto.randomUUID(),
      title,
      date,
      amount,
      payerId: byName.get(payer)!,
      eventId: activity.id,
      shares: equalShares(ids, participants),
      remainderTo: extras[index],
    };
    const key = keyFor(item, base);
    if (existing.has(key))
      throw new Error(
        date +
          "「" +
          title +
          "」はすでに同じ明細があります。二重計上を防ぐため、登録済みの行をCSVから外して選び直してください。",
      );
    if (seen.has(key)) repeated++;
    seen.add(key);
    return item;
  });
  const group = {
    ...base,
    activities: [...base.activities, activity],
    expenses: [...base.expenses, ...expenses],
  };
  return {
    group,
    activity,
    first: dates[0],
    rows: payments,
    newMembers,
    repeated,
    total: expenses.reduce((sum, e) => sum + e.amount, 0),
    ledger: calculateLedger(group),
  };
}

export type ImportPreview = ReturnType<typeof prepareImport>;
