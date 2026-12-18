import { Link2, Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { createGroup, remember } from "../../lib/groups-client";
import { limits, sameName } from "../../lib/forms";
import { Dialog, FormError, Actions } from "./common";

export default function CreateGroup({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [names, setNames] = useState(["", ""]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const list = useRef<HTMLDivElement>(null);

  function addRow() {
    const index = names.length;
    setNames([...names, ""]);
    requestAnimationFrame(() => list.current?.querySelectorAll("input")[index]?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked.current) return;
    const people = names.map((n) => n.trim()).filter(Boolean);
    if (!title.trim()) return setError("グループ名を入力してください。");
    if (people.length < 2) return setError("ニックネームを2人分以上入力してください。");
    if (people.some((name, i) => people.slice(0, i).some((other) => sameName(name, other))))
      return setError("同じ名前があります。メンバーを見分けられる名前にしてください。");
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const group = await createGroup(title.trim(), people);
      remember(group);
      window.location.href = new URL("/g/" + group.id, window.location.origin).href;
    } catch (e) {
      locked.current = false;
      setBusy(false);
      setError(e instanceof Error ? e.message : "グループを作れませんでした。");
    }
  }
  return (
    <Dialog title="グループを作る" busy={busy} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-body">
          <label className="field">
            グループ名
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例：週末の温泉旅行"
              maxLength={limits.title}
              data-initial
              required
            />
          </label>
          <fieldset className="member-fields">
            <legend>
              メンバー <small>2〜30人</small>
            </legend>
            <div ref={list}>
              {names.map((name, index) => (
                <div key={index} className="member-input">
                  <span className={`avatar color-${index % 6}`} aria-hidden="true">
                    {Array.from(name.trim())[0] || index + 1}
                  </span>
                  <input
                    value={name}
                    aria-label={`${index + 1}人目のニックネーム`}
                    maxLength={limits.name}
                    autoComplete="off"
                    placeholder="ニックネーム"
                    onChange={(e) =>
                      setNames(names.map((n, i) => (i === index ? e.target.value : n)))
                    }
                    onPaste={(e) => {
                      const entries = e.clipboardData
                        .getData("text")
                        .split(/[、,\n，]+/)
                        .map((n) => n.trim())
                        .filter(Boolean);
                      if (entries.length < 2) return;
                      e.preventDefault();
                      const next = [
                        ...names.slice(0, index),
                        ...entries,
                        ...names.slice(index + 1).filter((n) => n.trim()),
                      ];
                      if (
                        next.length > limits.members ||
                        entries.some((n) => n.length > limits.name)
                      ) {
                        setError("名前は1人40文字以内、合計30人までです。");
                        return;
                      }
                      setNames(next);
                      setError("");
                    }}
                  />
                  {names.length > 2 && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`${index + 1}人目の欄を外す`}
                      onClick={() => setNames(names.filter((_, i) => i !== index))}
                    >
                      <X />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {names.length < limits.members && (
              <button type="button" onClick={addRow} className="link-btn">
                <Plus />
                メンバーを追加
              </button>
            )}
          </fieldset>
          <p className="hint">
            名前は改行や読点で区切ってまとめて貼り付けられます。最初は全員で均等に割り、後から分け方を変更できます。
          </p>
          <p className="notice">
            <Link2 />
            共有リンクを知っている人は誰でも閲覧・編集できます。個人情報は入力しないでください。
          </p>
          <FormError message={error} />
        </div>
        <Actions busy={busy} onClose={onClose}>
          グループを作成
        </Actions>
      </form>
    </Dialog>
  );
}
