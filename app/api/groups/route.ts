import { getDb } from "../../../db";
import { groups } from "../../../db/schema";
import { creationInput } from "../../../lib/group-input";
import { readInput, reply, unavailable } from "../../../lib/group-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const initial = await readInput(request, creationInput);
  if (initial instanceof Response) return initial;
  const now = new Date().toISOString();
  try {
    const [group] = await getDb()
      .insert(groups)
      .values({
        id: crypto.randomUUID(),
        ...initial,
        expenses: [],
        activities: [],
        repayments: [],
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return reply({ group }, 201);
  } catch {
    return unavailable();
  }
}
