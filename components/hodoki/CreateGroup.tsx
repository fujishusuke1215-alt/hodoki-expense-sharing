import { FileInput, Link2, Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { createGroup, remember } from "../../lib/groups-client";
import { limits, sameName } from "../../lib/forms";
import { Dialog, FormError, Actions } from "./common";
import type { MemberDraft } from "../../lib/types";
import MemberIcon from "./MemberIcon";
import { ImportDialog } from "./CsvImport";

export default function CreateGroup({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [rows, setRows] = useState<MemberDraft[]>([{ name: "" }, { name: "" }]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const locked = useRef(false);
  const list = useRef<HTMLDivElement>(null);

  function focusName(index: number) {
    requestAnimationFrame(() =>
      list.current?.querySelectorAll<HTMLInputElement>(".member-input > input")[index]?.focus(),
    );
  }

  function addRow() {
    setRows([...rows, { name: "" }]);
    focusName(rows.length);
  }

  function update(index: number, changes: Partial<MemberDraft>) {
    setRows(rows.map((row, i) => (i === index ? { ...row, ...changes } : row)));
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked.current) return;
    const people = rows.map((row) => ({ ...row, name: row.name.trim() })).filter((row) => row.name);
    if (!title.trim()) return setError("グループ名を入力してください。");
    const unfinished = rows.findIndex((row) => row.icon && !row.name.trim());
    if (unfinished !== -1) {
      focusName(unfinished);
      return setError(`アイコンを選んだ${unfinished + 1}人目のニックネームを入力してください。`);
    }
    if (people.length < 2) return setError("ニックネームを2人分以上入力してください。");
    if (
      people.some(({ name }, i) => people.slice(0, i).some((other) => sameName(name, other.name)))
    )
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
        <div className="form-body" inert={busy}>
          <button
            type="button"
            className="link-btn import-switch"
            onClick={() => setImporting(true)}
          >
            <FileInput />
            WalicaのCSVから作る
          </button>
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
            <p className="hint icon-hint">
              左の丸を押すと、写真やイラストを選べます。名前だけでも作れます。
            </p>
            <div ref={list}>
              {rows.map((row, index) => (
                <div key={index} className="member-input">
                  <MemberIcon
                    member={row}
                    index={index}
                    onChange={(icon) => update(index, { icon })}
                  />
                  <input
                    value={row.name}
                    aria-label={`${index + 1}人目のニックネーム`}
                    maxLength={limits.name}
                    autoComplete="off"
                    placeholder="ニックネーム"
                    onChange={(e) => update(index, { name: e.target.value })}
                    onPaste={(e) => {
                      const entries = e.clipboardData
                        .getData("text")
                        .split(/[、,\n，]+/)
                        .map((n) => n.trim())
                        .filter(Boolean);
                      if (entries.length < 2) return;
                      e.preventDefault();
                      const rest = rows.slice(index + 1);
                      const pasted = entries.map((name, i) => {
                        const slot =
                          i === 0 ? row : !rest[0]?.name.trim() ? rest.shift() : undefined;
                        return { ...slot, name };
                      });
                      const next = [
                        ...rows.slice(0, index),
                        ...pasted,
                        ...rest.filter((r) => r.name.trim() || r.icon),
                      ];
                      if (
                        next.length > limits.members ||
                        entries.some((n) => n.length > limits.name)
                      ) {
                        setError("名前は1人40文字以内、合計30人までです。");
                        return;
                      }
                      setRows(next);
                      setError("");
                    }}
                  />
                  {rows.length > 2 && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`${index + 1}人目の欄を外す`}
                      onClick={() => {
                        setRows(rows.filter((_, i) => i !== index));
                        setError("");
                      }}
                    >
                      <X />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {rows.length < limits.members && (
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
      {importing && <ImportDialog initialTitle={title} onClose={() => setImporting(false)} />}
    </Dialog>
  );
}
