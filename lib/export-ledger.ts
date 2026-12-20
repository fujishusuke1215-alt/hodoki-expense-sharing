import { calculateLedger, expenseBreakdown, expensesForActivity, isEven } from "./splits.ts";
import type { ExpenseGroup } from "./types";

const reports = {
  expenses: {
    name: "立て替え明細",
    file: "01_立て替え明細.csv",
    detail: "支払日、品目、支払者、金額、各人の負担額",
  },
  shares: {
    name: "負担内訳",
    file: "02_負担内訳.csv",
    detail: "明細ごとに全員の対象・対象外、割合、端数を確認",
  },
  repayments: {
    name: "精算履歴",
    file: "03_精算履歴.csv",
    detail: "返した日、返した人、受け取った人、金額、メモ",
  },
  balances: {
    name: "メンバー別収支",
    file: "04_メンバー別収支.csv",
    detail: "立て替え、負担、返した額、受け取った額、残高",
  },
  suggestions: {
    name: "これからの精算",
    file: "05_精算案.csv",
    detail: "未精算分を誰にいくら返すかの提案",
  },
} as const;

export type Report = keyof typeof reports;

// Repayments belong to the whole book. A single outing cannot tell us
// which of those repayments settled its expenses.
export function exportPlan(group: ExpenseGroup, filter: string) {
  const activity = group.activities.find((a) => a.id === filter);
  const all = filter === "all";
  if (!all && filter !== "none" && !activity) throw new Error("出力する日程を選び直してください。");
  const scope = all
    ? "全日程"
    : activity
      ? activity.title + "（" + activity.date + "）"
      : "日程なし";
  const expenses = expensesForActivity(group.expenses, filter).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const ledger = all ? calculateLedger(group) : null;
  const files = [
    { id: "expenses", count: expenses.length },
    { id: "shares", count: expenses.length * group.members.length },
    ...(ledger
      ? ([
          { id: "repayments", count: group.repayments.length },
          { id: "balances", count: ledger.balances.length },
          { id: "suggestions", count: ledger.settlements.length },
        ] as const)
      : []),
  ] as const;
  return {
    scope,
    expenses,
    ledger,
    group,
    files: files.map((f) => ({ ...f, ...reports[f.id] })),
    total: expenses.reduce((sum, item) => sum + item.amount, 0),
    empty: expenses.length === 0 && (!all || group.repayments.length === 0),
  };
}

export type ExportPlan = ReturnType<typeof exportPlan>;
type Row = (string | number)[];

function* spendingRows({ group, expenses }: ExportPlan, byMember: boolean): Generator<Row> {
  const { members } = group;
  const people = new Map(members.map((m) => [m.id, m.name]));
  const outings = new Map(group.activities.map((a) => [a.id, a]));
  const identifiers = ["日程名", "日程の代表日", "分け方の設定元", "明細ID", "日程ID", "支払者ID"];
  const item = ["支払日", "品目", "立て替えた人"];
  yield byMember
    ? [
        ...item,
        "メンバー",
        "負担区分",
        "負担額（円）",
        "うち端数加算（円）",
        "分け方",
        "対象人数",
        "指定割合（%）",
        ...identifiers,
        "メンバーID",
      ]
    : [
        ...item,
        "立て替え額（円）",
        "分け方",
        "対象人数",
        ...members.map((m) => "負担額（円）｜" + m.name),
        ...identifiers,
      ];

  for (const e of expenses) {
    const activity = e.eventId ? outings.get(e.eventId) : undefined;
    const shares = e.shares ?? group.shares;
    const { amounts, extra } = expenseBreakdown(e, group);
    const even = isEven(shares);
    const mode = even ? "均等" : "割合指定";
    const count = members.filter((m) => shares[m.id] > 0).length;
    const common = [e.date, e.title, people.get(e.payerId)!];
    const refs = [
      activity?.title ?? "日程なし",
      activity?.date ?? "",
      e.shares ? "明細" : "グループ",
      e.id,
      activity?.id ?? "",
      e.payerId,
    ];
    if (!byMember) {
      // Blank = not involved. A participant whose share rounds to zero
      // still appears as the number 0.
      yield [
        ...common,
        e.amount,
        mode,
        count,
        ...members.map((m) => (shares[m.id] ? amounts[m.id] : "")),
        ...refs,
      ];
      continue;
    }
    for (const m of members) {
      yield [
        ...common,
        m.name,
        shares[m.id] ? "対象" : "対象外",
        amounts[m.id],
        Number(extra.includes(m.id)),
        mode,
        count,
        even ? "" : shares[m.id],
        ...refs,
        m.id,
      ];
    }
  }
}

export function* reportRows(plan: ExportPlan, report: Report): Generator<Row> {
  if (report === "expenses" || report === "shares") {
    yield* spendingRows(plan, report === "shares");
    return;
  }
  const { group, ledger } = plan;
  if (!ledger) throw new Error("精算と収支は全日程で出力してください。");
  switch (report) {
    case "repayments": {
      yield [
        "精算日",
        "返した人",
        "受け取った人",
        "精算額（円）",
        "メモ",
        "精算記録ID",
        "返した人ID",
        "受け取った人ID",
      ];
      const names = new Map(group.members.map((m) => [m.id, m.name]));
      for (const r of [...group.repayments].sort((a, b) => a.date.localeCompare(b.date))) {
        yield [
          r.date,
          names.get(r.fromId)!,
          names.get(r.toId)!,
          r.amount,
          r.note,
          r.id,
          r.fromId,
          r.toId,
        ];
      }
      return;
    }
    case "balances":
      yield [
        "メンバー",
        "立て替え合計（円）",
        "負担合計（円）",
        "返した額（円）",
        "受け取った額（円）",
        "残高（円）",
        "残高の意味",
        "メンバーID",
      ];
      for (const r of ledger.balances) {
        yield [
          r.member.name,
          r.paid,
          r.owed,
          r.sent,
          r.received,
          r.net,
          r.net === 0 ? "精算なし" : r.net > 0 ? "受け取る" : "返す",
          r.member.id,
        ];
      }
      return;
    case "suggestions":
      yield ["区分", "返す人", "受け取る人", "予定額（円）", "返す人ID", "受け取る人ID"];
      for (const r of ledger.settlements) {
        yield ["精算案（未精算）", r.from.name, r.to.name, r.amount, r.from.id, r.to.id];
      }
  }
}
