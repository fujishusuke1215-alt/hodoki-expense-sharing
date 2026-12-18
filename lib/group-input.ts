import { z } from "zod";
import { isDay, limits, sameName } from "./forms.ts";
import { isPortrait, pixelLength, storedPhoto, type Portrait } from "./avatars.ts";

const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/)
  .refine((key) => !Object.hasOwn(Object.prototype, key));
const title = z.string().trim().min(1).max(limits.title);
const name = z.string().trim().min(1).max(limits.name);
const day = z.string().refine(isDay);
const amount = z.number().int().min(1).max(limits.amount);
const ratios = z.record(id, z.number().finite().min(0).max(100));
const icon = z.union([
  z.custom<Portrait>(isPortrait),
  z
    .object({
      pixels: z
        .string()
        .length(pixelLength)
        .regex(/^[A-Za-z0-9+/]+$/),
    })
    .strict(),
  z.object({ photoId: z.string().uuid() }).strict(),
]);

function distinct<T extends { id: string }>(items: T[]) {
  return new Set(items.map((item) => item.id)).size === items.length;
}

const basic = z.object({
  title,
  members: z
    .array(z.object({ id, name, icon: icon.optional() }))
    .min(2)
    .max(limits.members)
    .refine(distinct),
  shares: ratios,
});
const editable = basic.extend({
  activities: z
    .array(z.object({ id, title, date: day }))
    .max(limits.activities)
    .refine(distinct),
  expenses: z
    .array(
      z.object({
        id,
        title,
        amount,
        payerId: id,
        date: day,
        shares: ratios.nullable(),
        eventId: id.nullish(),
      }),
    )
    .max(limits.expenses)
    .refine(distinct),
  repayments: z
    .array(
      z.object({
        id,
        fromId: id,
        toId: id,
        amount,
        date: day,
        note: z.string().trim().max(limits.note).default(""),
      }),
    )
    .max(limits.repayments)
    .refine(distinct),
});

function validShares(shares: Record<string, number>, ids: Set<string>) {
  if (Object.keys(shares).length !== ids.size || Object.keys(shares).some((key) => !ids.has(key)))
    return false;
  const sum = Object.values(shares).reduce((n, val) => n + val, 0);
  // Allow only floating-point noise, e.g. six equal weights of 100/6.
  return Math.abs(sum - 100) < 1e-9;
}

export const creationInput = basic.refine((group) => {
  const ids = new Set(group.members.map((m) => m.id));
  return (
    validShares(group.shares, ids) &&
    group.members.every((member) => !storedPhoto(member.icon)) &&
    group.members.every(
      (member, i) => !group.members.slice(0, i).some((other) => sameName(other.name, member.name)),
    )
  );
});

export const groupInput = editable.refine((group) => {
  const people = new Set(group.members.map((m) => m.id));
  const outings = new Set(group.activities.map((a) => a.id));
  return (
    validShares(group.shares, people) &&
    group.expenses.every(
      (e) =>
        people.has(e.payerId) &&
        (e.shares === null || validShares(e.shares, people)) &&
        (e.eventId == null || outings.has(e.eventId)),
    ) &&
    group.repayments.every((p) => p.fromId !== p.toId && people.has(p.fromId) && people.has(p.toId))
  );
});

export const changeInput = z.object({
  version: z.number().int().positive().safe(),
  group: groupInput,
});
