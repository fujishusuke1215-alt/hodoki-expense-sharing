import { equalShares, evenlyAmongAll, isEven, toPercentages, type Shares } from "./splits.ts";
import type { ExpenseGroup, Member } from "./types";

export function updateRow<T extends { id: string }>(items: T[], row: T) {
  return items.some((item) => item.id === row.id)
    ? items.map((item) => (item.id === row.id ? row : item))
    : [...items, row];
}

export function setDefault(group: ExpenseGroup, shares: Shares, keepPast: boolean): ExpenseGroup {
  if (group.members.every((m) => group.shares[m.id] === shares[m.id])) return group;
  return {
    ...group,
    shares,
    expenses: keepPast
      ? group.expenses.map((item) => (item.shares ? item : { ...item, shares: group.shares }))
      : group.expenses,
  };
}

export function addMember(group: ExpenseGroup, member: Member, keepPast: boolean): ExpenseGroup {
  const members = [...group.members, member];
  const shares = evenlyAmongAll(group.shares)
    ? equalShares(members.map((m) => m.id))
    : toPercentages({ ...group.shares, [member.id]: 100 / group.members.length }, members);
  const expenses = group.expenses.map((item) => {
    if (!item.shares && !keepPast) return item;
    return { ...item, shares: { ...(item.shares ?? group.shares), [member.id]: 0 } };
  });
  return { ...group, members, shares, expenses };
}

export function removalReason(group: ExpenseGroup, id: string) {
  if (group.members.length <= 2) return "2人以上のグループで利用できます。";
  if (group.expenses.some((row) => row.payerId === id)) return "この人が立て替えた記録があります。";
  if (group.repayments.some((row) => row.fromId === id || row.toId === id))
    return "この人の精算記録があります。";
  if (group.shares[id] === 100) return "先にグループの分け方を変更してください。";
  if (group.expenses.some((e) => e.shares?.[id] === 100))
    return "この人だけが負担する明細があります。";
  return "";
}

export function removeMember(group: ExpenseGroup, id: string): ExpenseGroup {
  const reason = removalReason(group, id);
  if (reason) throw new Error(reason);
  const members = group.members.filter((m) => m.id !== id);
  const ids = members.map((m) => m.id);
  function remaining(map: Shares) {
    const next = Object.fromEntries(ids.map((key) => [key, map[key]]));
    if (map[id] === 0) return next;
    if (isEven(next))
      return equalShares(
        ids,
        ids.filter((key) => next[key] > 0),
      );
    return toPercentages(next, members);
  }
  return {
    ...group,
    members,
    shares: remaining(group.shares),
    expenses: group.expenses.map((row) =>
      row.shares
        ? {
            ...row,
            shares: remaining(row.shares),
            remainderTo: row.shares[id] ? undefined : row.remainderTo,
          }
        : row,
    ),
  };
}

export function removeActivity(group: ExpenseGroup, id: string) {
  return {
    ...group,
    activities: group.activities.filter((a) => a.id !== id),
    expenses: group.expenses.map((e) => (e.eventId === id ? { ...e, eventId: null } : e)),
  };
}
