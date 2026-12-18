import { env } from "cloudflare:workers";
import { getDb } from "../../../db";
import { groups } from "../../../db/schema";
import { creationInput } from "../../../lib/group-input";
import { readInput, reply, unavailable } from "../../../lib/group-api";
import { saveWithPhotos } from "../../../lib/avatar-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const initial = await readInput(request, creationInput);
  if (initial instanceof Response) return initial;
  const now = new Date().toISOString();
  try {
    const id = crypto.randomUUID();
    const group = await saveWithPhotos(env.BUCKET, id, [], initial.members, async (members) => {
      const [created] = await getDb()
        .insert(groups)
        .values({
          id,
          ...initial,
          members,
          expenses: [],
          activities: [],
          repayments: [],
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return created;
    });
    return group ? reply({ group }, 201) : unavailable();
  } catch {
    return unavailable();
  }
}
