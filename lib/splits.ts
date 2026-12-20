import type { Expense, ExpenseGroup, Member, Settlement } from "./types";

export type Shares = Record<string, number>;
const yen = new Intl.NumberFormat("ja-JP", {
  style: "currency",
  currency: "JPY",
  maximumFractionDigits: 0,
});
export const formatYen = (amount: number) => yen.format(amount);
export const formatPercent = (percentage: number) => Number(percentage.toFixed(2)) + "%";

// A member's index is the deterministic tie-breaker, independent of the order
// in which properties arrived over the network. No yen ever disappear.
function distribute(total: number, weights: number[]) {
  const denominator = weights.reduce((sum, weight) => sum + weight, 0);
  if (!denominator) throw new Error("分ける人を1人以上選んでください。");
  const numerators = weights.map((weight) => total * weight);
  const parts = numerators.map((n) => Math.floor(n / denominator));
  const left = total - parts.reduce((sum, n) => sum + n, 0);
  const order = numerators
    .map((n, i) => ({ i, remainder: n % denominator }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  const extra = order.slice(0, left).map(({ i }) => i);
  for (const i of extra) parts[i]++;
  return { parts, extra };
}

function byMember(ids: string[], values: number[]): Shares {
  return Object.fromEntries(ids.map((id, index) => [id, values[index]]));
}

export function equalShares(memberIds: string[], selected = memberIds): Shares {
  const included = new Set(selected);
  if (!included.size) throw new Error("分ける人を1人以上選んでください。");
  // Preserve equality in the existing percentage map, even for thirds.
  // Rounding here would weight the first person more heavily on large bills.
  return byMember(
    memberIds,
    memberIds.map((id) => (included.has(id) ? 100 / included.size : 0)),
  );
}

export function isEven(shares: Shares) {
  const positive = Object.values(shares).filter((value) => value > 0);
  return positive.length > 0 && positive.every((value) => value === positive[0]);
}

// A 50 / 50 / 0 split is even for two participants, but not for the whole group.
export function evenlyAmongAll(shares: Shares) {
  return isEven(shares) && Object.values(shares).every((value) => value > 0);
}

// For a percentage editor only. Equal splits are never booked from this preview.
export function toPercentages(weights: Shares, members: Member[]): Shares {
  const ids = members.map((m) => m.id);
  const { parts } = distribute(
    10000,
    ids.map((id) => weights[id]),
  );
  return byMember(
    ids,
    parts.map((n) => n / 100),
  );
}

function splitByPercent(amount: number, shares: Shares, members: Member[]) {
  const ids = members.map((m) => m.id);
  const values = ids.map((id) => shares[id]);
  // Integer weights: amount <= 100,000,000 and weight <= 10,000.
  // Older stored percentages keep their explicit ratios, including 33.34/33.33/33.33.
  let weights: number[];
  if (isEven(shares)) weights = values.map((n) => (n > 0 ? 1 : 0));
  else if (values.every((n) => Math.round(n * 100) / 100 === n))
    weights = values.map((n) => Math.round(n * 100));
  else weights = values; // Historical maps with extra precision.
  const { parts, extra } = distribute(amount, weights);
  return { amounts: byMember(ids, parts), extra: extra.map((i) => ids[i]) };
}

export function amountByPercent(amount: number, shares: Shares, members: Member[]): Shares {
  return splitByPercent(amount, shares, members).amounts;
}

type SplitInput = Pick<Expense, "amount" | "shares" | "remainderTo">;
type SplitGroup = Pick<ExpenseGroup, "members" | "shares">;

// Export the extra yen from the actual allocation. Reconstructing it from a
// rounded percentage could disagree with a third or an imported split.
export function expenseBreakdown(expense: SplitInput, group: SplitGroup) {
  if (expense.remainderTo && expense.shares) {
    const shares = expense.shares;
    const extra = new Set(expense.remainderTo);
    const count = Object.values(shares).filter((n) => n > 0).length;
    const base = Math.floor(expense.amount / count);
    const amounts = Object.fromEntries(
      group.members.map(({ id }) => [id, shares[id] ? base + Number(extra.has(id)) : 0]),
    );
    return { amounts, extra: expense.remainderTo };
  }
  return splitByPercent(expense.amount, expense.shares ?? group.shares, group.members);
}

export function expenseAllocations(expense: SplitInput, group: SplitGroup) {
  return expenseBreakdown(expense, group).amounts;
}

// Changing the label, date, payer or icon must not move a rounding yen.
export function keptRemainder(item: Expense | undefined, amount: number, shares: Shares | null) {
  if (!item?.remainderTo || item.amount !== amount || !shares || !item.shares) return;
  const prior = item.shares;
  if (Object.keys(shares).every((id) => shares[id] === prior[id])) return item.remainderTo;
}

type LedgerInput = Pick<ExpenseGroup, "members" | "shares" | "expenses"> &
  Partial<Pick<ExpenseGroup, "repayments">>;

export function calculateLedger(group: LedgerInput) {
  const entries = group.members.map((member) => ({
    member,
    paid: 0,
    owed: 0,
    sent: 0,
    received: 0,
  }));
  const people = new Map(entries.map((row) => [row.member.id, row]));
  let total = 0;
  for (const expense of group.expenses) {
    total += expense.amount;
    people.get(expense.payerId)!.paid += expense.amount;
    const allocations = expenseAllocations(expense, group);
    for (const row of entries) row.owed += allocations[row.member.id];
  }
  for (const repayment of group.repayments ?? []) {
    people.get(repayment.fromId)!.sent += repayment.amount;
    people.get(repayment.toId)!.received += repayment.amount;
  }
  const balances = entries.map((row) => ({
    ...row,
    net: row.paid - row.owed + row.sent - row.received,
  }));
  const queue = (sign: 1 | -1) =>
    balances
      .filter((row) => sign * row.net > 0)
      .map((row) => ({ member: row.member, amount: sign * row.net }))
      .sort((a, b) => b.amount - a.amount);
  const creditors = queue(1),
    debtors = queue(-1);
  const settlements: Settlement[] = [];
  let i = 0,
    j = 0;
  while (i < creditors.length && j < debtors.length) {
    const to = creditors[i],
      from = debtors[j];
    const amount = Math.min(to.amount, from.amount);
    settlements.push({ from: from.member, to: to.member, amount });
    to.amount -= amount;
    from.amount -= amount;
    if (!to.amount) i++;
    if (!from.amount) j++;
  }
  return {
    total,
    balances,
    settlements,
    outstanding: settlements.reduce((sum, row) => sum + row.amount, 0),
  };
}

export type Ledger = ReturnType<typeof calculateLedger>;

export function expensesForActivity(expenses: Expense[], filter: string) {
  return expenses.filter(
    (e) => filter === "all" || (filter === "none" ? !e.eventId : e.eventId === filter),
  );
}

export function settlementNote(title: string, ledger: Ledger) {
  const transfers = ledger.settlements.map(
    (s) => `${s.from.name} → ${s.to.name}　${formatYen(s.amount)}`,
  );
  return [
    `${title}｜精算メモ`,
    `立て替え合計 ${formatYen(ledger.total)}`,
    ...(transfers.length ? transfers : ["精算はありません"]),
  ].join("\n");
}
