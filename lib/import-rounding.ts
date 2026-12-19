import { limits } from "./forms.ts";

// Only fractional yen are combined. n! is divisible by every possible party
// size, so ties such as 1/3 + 1/6 and 1/2 stay exact even after 500 expenses.
const units = Array.from({ length: limits.members }, (_, i) => BigInt(i + 1)).reduce(
  (a, b) => a * b,
);

type Row = { seats: number; assigned: Set<string> };
type Person = { id: string; quota: bigint; rows: Row[] };

// One seat is one extra yen on an expense. Move an existing assignment if
// necessary, but only to a row that person shared. Never cross a participant
// boundary to satisfy an aggregate rounding target.
function place(person: Person, people: Map<string, Person>, visited = new Set<string>()): boolean {
  if (visited.has(person.id)) return false;
  visited.add(person.id);
  for (const row of person.rows) {
    if (row.assigned.size < row.seats && !row.assigned.has(person.id)) {
      row.assigned.add(person.id);
      return true;
    }
  }
  for (const row of person.rows) {
    if (row.assigned.has(person.id)) continue;
    for (const other of row.assigned) {
      if (place(people.get(other)!, people, visited)) {
        row.assigned.delete(other);
        row.assigned.add(person.id);
        return true;
      }
    }
  }
  return false;
}

export function allocateRemainders(
  payments: { amount: number; participants: string[] }[],
  ids: string[],
): (string[] | undefined)[] {
  const people = new Map<string, Person>(ids.map((id) => [id, { id, quota: 0n, rows: [] }]));
  const rows = payments.map(({ amount, participants }) => {
    const seats = amount % participants.length;
    const row: Row = { seats, assigned: new Set() };
    if (seats) {
      const fraction = (BigInt(seats) * units) / BigInt(participants.length);
      for (const id of participants) {
        const person = people.get(id)!;
        person.quota += fraction;
        person.rows.push(row);
      }
    }
    return row;
  });

  // Meet everyone's floor first, alternating between members. Then prioritize
  // the largest remaining fractions. A disconnected subset can be full already.
  const order = [...people.values()];
  const error = "端数を配分できません。金額と負担する人を確認してください。";
  while (order.some((person) => person.quota >= units)) {
    for (const person of order) {
      if (person.quota < units) continue;
      if (!place(person, people)) throw new Error(error);
      person.quota -= units;
    }
  }
  order.sort((a, b) => Number(b.quota - a.quota));
  for (const person of order) {
    if (person.quota > 0n) place(person, people);
  }
  return rows.map(({ seats, assigned }) => {
    if (seats !== assigned.size) throw new Error(error);
    return seats ? [...assigned] : undefined;
  });
}
