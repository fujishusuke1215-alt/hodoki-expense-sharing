import type { ExpenseGroup, MemberDraft } from "./types";
import { equalShares } from "./splits.ts";

const storageKey = "hodoki.recent";
type Recent = Pick<ExpenseGroup, "id" | "title" | "updatedAt">;

export function recentGroups(): Recent[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(list))
      return list
        .filter(
          (row) =>
            row &&
            typeof row.title === "string" &&
            typeof row.id === "string" &&
            /^[a-f0-9-]{36}$/i.test(row.id),
        )
        .slice(0, 8);
  } catch {
    /* Storage may be unavailable on a shared device. */
  }
  return [];
}

function writeRecent(rows: Recent[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(rows.slice(0, 8)));
    return true;
  } catch {
    return false;
  }
}

export function remember({ id, title, updatedAt }: Recent) {
  return writeRecent([
    { id, title, updatedAt },
    ...recentGroups().filter((item) => item.id !== id),
  ]);
}

export function forget(id: string) {
  return writeRecent(recentGroups().filter((item) => item.id !== id));
}

export class Conflict extends Error {
  latest: ExpenseGroup;
  constructor(latest: ExpenseGroup) {
    super("別の人が先に変更しました。");
    this.latest = latest;
  }
}

export class NotFound extends Error {}
export class Uncertain extends Error {}

async function call(url: string, method: "GET" | "PUT" | "POST", body?: unknown) {
  const fallback =
    method === "GET"
      ? "グループを読み込めません。通信状況を確認してください。"
      : method === "POST"
        ? "グループの作成を確認できませんでした。通信状況を確認して、もう一度お試しください。"
        : "保存結果を確認できません。二重に記録しないように、最新の内容を確認してください。";
  let response: Response;
  let data: { group?: ExpenseGroup; readAt?: string; error?: string };
  try {
    response = await fetch(url, {
      method,
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
      ...(body
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    });
    data = await response.json();
  } catch {
    throw new Uncertain(fallback);
  }
  if (response.status === 409 && data?.group) throw new Conflict(data.group);
  if (response.status === 404) throw new NotFound(data?.error || "グループが見つかりません。");
  if (response.status >= 500) throw new Uncertain(fallback);
  if (!response.ok || !data?.group) throw new Error(data?.error || fallback);
  return { group: data.group, readAt: data.readAt };
}

const endpoint = (id: string) => "/api/groups/" + encodeURIComponent(id);
export const loadSnapshot = (id: string) => call(endpoint(id), "GET");
export const loadGroup = async (id: string) => (await loadSnapshot(id)).group;

async function writeGroup(url: string, method: "POST" | "PUT", body: unknown) {
  return (await call(url, method, body)).group;
}

export async function createImportedGroup({
  id,
  title,
  members,
  shares,
  activities,
  expenses,
  repayments,
}: ExpenseGroup) {
  return writeGroup("/api/groups/import", "POST", {
    id,
    group: { title, members, shares, activities, expenses, repayments },
  });
}

export async function createGroup(title: string, drafts: MemberDraft[]) {
  const members = drafts.map((draft) => ({ ...draft, id: crypto.randomUUID() }));
  return writeGroup("/api/groups", "POST", {
    title,
    members,
    shares: equalShares(members.map((m) => m.id)),
  });
}

export async function saveGroup({
  id,
  version,
  title,
  members,
  shares,
  activities,
  expenses,
  repayments,
}: ExpenseGroup) {
  return writeGroup(endpoint(id), "PUT", {
    version,
    group: { title, members, shares, activities, expenses, repayments },
  });
}
