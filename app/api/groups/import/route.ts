import { eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { groups } from "../../../../db/schema";
import { importInput } from "../../../../lib/group-input";
import { exampleCsv } from "../../../../lib/walica-csv";
import { readInput, reply, unavailable } from "../../../../lib/group-api";

export const dynamic = "force-dynamic";

export function GET() {
  return new Response("\uFEFF" + exampleCsv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="hodoki-example.csv"',
    },
  });
}

export async function POST(request: Request) {
  const input = await readInput(request, importInput);
  if (input instanceof Response) return input;
  const { id, group } = input;
  const now = new Date().toISOString();
  try {
    // A single INSERT for the entire preview. Reuse the preview's random ID
    // on retry so a lost response cannot create a second shared group.
    const db = getDb();
    const [created] = await db
      .insert(groups)
      .values({ ...group, id, version: 1, createdAt: now, updatedAt: now })
      .onConflictDoNothing()
      .returning();
    if (created) return reply({ group: created }, 201);
    const [saved] = await db.select().from(groups).where(eq(groups.id, id)).limit(1);
    if (saved?.activities.some((a) => a.id === group.activities[0].id))
      return reply({ group: saved });
    return reply({ error: "このグループはすでに作成されています。履歴を確認してください。" }, 409);
  } catch {
    return unavailable();
  }
}
