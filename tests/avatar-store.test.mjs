import assert from "node:assert/strict";
import { test } from "node:test";
import { decode } from "fast-png";
import { iconSize, pixelLength } from "../lib/avatars.ts";
import { photoKey, saveWithPhotos, keepsOwnPhotos } from "../lib/avatar-store.ts";

const prior = { id: "a", name: "あき", icon: { photoId: crypto.randomUUID() } };
const oldKey = photoKey("trip", prior.icon.photoId);
const draft = { ...prior, icon: { pixels: "A".repeat(pixelLength) } };

function memoryBucket() {
  const data = new Map([[oldKey, "old"]]);
  return {
    data,
    put: async (k, v) => data.set(k, v),
    delete: async (keys) => keys.forEach((k) => data.delete(k)),
  };
}

test("既存の画像を別の人や別グループへ参照だけで移せない", () => {
  assert.ok(keepsOwnPhotos([prior], [{ ...prior, name: "あきら" }]));
  assert.ok(keepsOwnPhotos([prior], [draft]));
  assert.ok(!keepsOwnPhotos([], [prior]));
  assert.ok(!keepsOwnPhotos([prior], [{ ...prior, id: "b" }]));
  assert.ok(!keepsOwnPhotos([draft], [prior]));
});

test("画像は固定寸法のPNGになり、保存が確定するまでは旧画像を残す", async () => {
  const bucket = memoryBucket();
  const members = await saveWithPhotos(bucket, "trip", [prior], [draft], async (next) => {
    assert.equal(bucket.data.size, 2);
    assert.ok(bucket.data.has(oldKey));
    assert.ok(!("pixels" in next[0].icon));
    return next;
  });
  assert.ok(!bucket.data.has(oldKey));
  const png = decode(bucket.data.get(photoKey("trip", members[0].icon.photoId)));
  assert.deepEqual([png.width, png.height], [iconSize, iconSize]);
  await saveWithPhotos(bucket, "trip", members, [], async () => []);
  assert.equal(bucket.data.size, 0);
});

test("競合時は負けた操作が追加した画像だけを破棄し、既存の画像は残す", async () => {
  const bucket = memoryBucket();
  const lost = await saveWithPhotos(bucket, "trip", [prior], [draft], async () => undefined);
  assert.equal(lost, undefined);
  assert.deepEqual([...bucket.data.keys()], [oldKey]);
});

test("画像転送が一部失敗したときはグループを書き換えず、転送済みの画像も片付ける", async () => {
  const bucket = memoryBucket();
  const put = bucket.put;
  let count = 0;
  bucket.put = async (k, v) => {
    if (++count === 2) throw new Error("interrupted");
    await put(k, v);
  };
  let wrote = false;
  await assert.rejects(
    saveWithPhotos(bucket, "trip", [prior], [draft, { ...draft, id: "b" }], async () => {
      wrote = true;
    }),
    /upload failed/,
  );
  assert.equal(wrote, false);
  assert.deepEqual([...bucket.data.keys()], [oldKey]);
});

test("保存応答が不明なときは両方の画像を保持し、書き込めたデータを壊さない", async () => {
  const bucket = memoryBucket();
  await assert.rejects(
    saveWithPhotos(bucket, "trip", [prior], [draft], async () => {
      throw new Error("unknown");
    }),
    /unknown/,
  );
  assert.ok(bucket.data.has(oldKey));
  assert.equal(bucket.data.size, 2);
});

test("画像なしの従来グループはストレージがなくても操作できる", async () => {
  const old = [{ id: "old", name: "なつ" }];
  const result = await saveWithPhotos(undefined, "trip", old, old, async (rows) => rows);
  assert.deepEqual(result, old);
});
