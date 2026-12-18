import { equalShares } from "./splits.ts";
import type { ExpenseGroup } from "./types";

const members = [
  { id: "haru", name: "はる" },
  { id: "sota", name: "そうた" },
  { id: "mio", name: "みお" },
];
const ids = members.map((m) => m.id);
const date = "2026-06-13";

export function exampleTrip(cafeForTwo = true): ExpenseGroup {
  return {
    id: "demo",
    title: "鎌倉日帰り旅",
    version: 1,
    members,
    shares: equalShares(ids),
    activities: [{ id: "outing", title: "鎌倉・江の島", date }],
    repayments: [],
    expenses: [
      {
        id: "lunch",
        title: "海辺のランチ",
        payerId: "haru",
        amount: 6600,
        date,
        shares: null,
        eventId: "outing",
      },
      {
        id: "train",
        title: "電車の切符",
        payerId: "sota",
        amount: 2400,
        date,
        shares: null,
        eventId: "outing",
      },
      {
        id: "cafe",
        title: "カフェ",
        payerId: "mio",
        amount: 1200,
        date,
        shares: cafeForTwo ? equalShares(ids, ["haru", "mio"]) : null,
        eventId: "outing",
      },
    ],
  };
}
