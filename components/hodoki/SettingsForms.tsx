import { useState, type FormEvent } from "react";
import { CalendarDays, Info, Link2, Share2 } from "lucide-react";
import { limits, sameName, today } from "../../lib/forms";
import {
  addMember,
  removeActivity,
  removeMember,
  setDefault,
  updateRow,
} from "../../lib/group-changes";
import { calculateLedger, formatYen } from "../../lib/splits";
import type { ExpenseGroup, MemberDraft } from "../../lib/types";
import { Actions, CopyButton, DayField, FormError } from "./common";
import MemberIcon from "./MemberIcon";
import { SplitFields, useSplit } from "./SplitFields";
import type { SaveForm, Editor } from "./editor";

function PastOption({
  group,
  keep,
  onChange,
}: {
  group: ExpenseGroup;
  keep: boolean;
  onChange: (value: boolean) => void;
}) {
  const count = group.expenses.filter((e) => !e.shares).length;
  if (!count) return null;
  return (
    <div className="past-option">
      <label>
        <input type="checkbox" checked={keep} onChange={(e) => onChange(e.target.checked)} />
        これまでの負担額を変えない
      </label>
      <p className="hint">
        {keep
          ? `グループ設定を使う${count}件を、今の割合で固定します。新しい割合は次に「グループ設定」を選んだときに使います。`
          : `グループ設定を使う過去の${count}件も分け直します。返す金額が変わる場合があります。`}
      </p>
    </div>
  );
}

export function DefaultsForm({ group, busy, onClose, onSave }: SaveForm) {
  const split = useSplit(group, group.shares, true);
  const [keep, setKeep] = useState(true);
  const changed =
    !!split.shares && group.members.some((m) => split.shares![m.id] !== group.shares[m.id]);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (split.problem || !split.shares || !changed) return;
    onSave(setDefault(group, split.shares, keep), "グループの分け方を保存しました");
  }
  return (
    <form onSubmit={submit}>
      <div className="form-body">
        <p className="hint">
          立て替えの追加で「グループ設定」を選んだときの割合です。参加者や割合を個別に決めた明細には影響しません。
        </p>
        <SplitFields split={split} />
        {changed && <PastOption group={group} keep={keep} onChange={setKeep} />}
      </div>
      <Actions onClose={onClose} busy={busy} disabled={!!split.problem || !changed}>
        分け方を保存
      </Actions>
    </form>
  );
}

export function MemberForm({
  item,
  group,
  busy,
  onClose,
  onSave,
}: SaveForm & Extract<Editor, { kind: "member" }>) {
  const [draft, setDraft] = useState<MemberDraft>({ name: item?.name ?? "", icon: item?.icon });
  const { name } = draft;
  const index = item ? group.members.findIndex((m) => m.id === item.id) : group.members.length;
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("ニックネームを入力してください。");
    if (group.members.some((m) => m.id !== item?.id && sameName(m.name, name)))
      return setError("この名前は使われています。見分けられる名前にしてください。");
    if (!item && group.members.length >= limits.members)
      return setError("メンバーは30人までです。");
    const member = { ...draft, id: item?.id ?? crypto.randomUUID(), name: name.trim() };
    onSave(
      item
        ? { ...group, members: updateRow(group.members, member) }
        : addMember(group, member, keep),
      item ? "メンバーの情報を変更しました" : "メンバーを追加しました",
    );
  }
  return (
    <form onSubmit={submit}>
      <div className="form-body">
        <div className="field">
          <label htmlFor="member-name">ニックネーム</label>
          <div className="member-input">
            <MemberIcon
              member={draft}
              index={index}
              onChange={(icon) => setDraft({ ...draft, icon })}
            />
            <input
              id="member-name"
              data-initial
              required
              maxLength={limits.name}
              value={name}
              placeholder="ニックネーム"
              onChange={(e) => {
                setDraft({ ...draft, name: e.target.value });
                setError("");
              }}
            />
          </div>
          <p className="hint">左の丸を押すと、写真やイラストを選べます。</p>
        </div>
        {item ? (
          <p className="hint">
            変更した名前とアイコンは、過去の立て替えや精算記録にも表示されます。
          </p>
        ) : (
          <>
            <p className="hint">
              追加する人の負担は全体の{group.members.length + 1}
              分の1です。残りはこれまでの割合に応じて分けます。
            </p>
            <PastOption group={group} keep={keep} onChange={setKeep} />
          </>
        )}
        <FormError message={error} />
      </div>
      <Actions onClose={onClose} busy={busy} disabled={!name.trim()}>
        {item ? "変更を保存" : "メンバーを追加"}
      </Actions>
    </form>
  );
}

export function LabelForm({
  editor,
  group,
  busy,
  onClose,
  onSave,
}: SaveForm & { editor: Extract<Editor, { kind: "title" | "activity" }> }) {
  const outing = editor.kind === "activity";
  const item = editor.kind === "activity" ? editor.item : undefined;
  const [name, setName] = useState(outing ? (item?.title ?? "") : group.title);
  const [date, setDate] = useState(() => item?.date ?? today());
  const full = outing && !item && group.activities.length >= limits.activities;
  function submit(e: FormEvent) {
    e.preventDefault();
    const title = name.trim();
    if (!title || full) return;
    if (!outing) return onSave({ ...group, title }, "グループ名を変更しました");
    const activity = { id: item?.id ?? crypto.randomUUID(), title, date };
    onSave(
      { ...group, activities: updateRow(group.activities, activity) },
      item ? "日程を変更しました" : "日程を追加しました",
    );
  }
  return (
    <form onSubmit={submit}>
      <div className="form-body">
        <label className="field">
          {outing ? "日程の名前" : "グループ名"}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={limits.title}
            required
            data-initial
            placeholder={outing ? "例：秋のキャンプ" : "例：大学の友達"}
          />
        </label>
        {outing && (
          <>
            <DayField value={date} onChange={setDate} />
            <p className="notice">
              <CalendarDays />
              {item
                ? "日程を変えても、各明細の支払日は変わりません。"
                : "同じメンバーの旅行や食事を日程ごとにまとめられます。精算は全日程を通して計算します。"}
            </p>
          </>
        )}
        {full && (
          <p role="alert" className="error">
            日程は200件までです。
          </p>
        )}
      </div>
      <Actions busy={busy} onClose={onClose} disabled={!name.trim() || full}>
        {outing && !item ? "日程を追加" : "変更を保存"}
      </Actions>
    </form>
  );
}

export function DeleteForm({
  group,
  busy,
  onClose,
  onSave,
  item,
  collection,
}: SaveForm & Extract<Editor, { kind: "delete" }>) {
  const next =
    collection === "members"
      ? removeMember(group, item.id)
      : collection === "activities"
        ? removeActivity(group, item.id)
        : collection === "expenses"
          ? { ...group, expenses: group.expenses.filter((e) => e.id !== item.id) }
          : { ...group, repayments: group.repayments.filter((e) => e.id !== item.id) };
  const before = calculateLedger(group).outstanding;
  const after = calculateLedger(next).outstanding;
  const label =
    "name" in item
      ? item.name
      : "fromId" in item
        ? `${group.members.find((m) => m.id === item.fromId)?.name} から ${group.members.find((m) => m.id === item.toId)?.name} へ ${formatYen(item.amount)}`
        : item.title + ("amount" in item ? "　" + formatYen(item.amount) : "");
  const reasons = {
    activities: "日程を削除しても、各明細は「日程なし」として残ります。",
    members: "このメンバーを外し、過去の負担を残りのメンバーで分け直します。",
    expenses: "この立て替えを削除して精算額を計算し直します。すでに返した記録は残ります。",
    repayments: "この記録を削除すると、その分はまだ返していないものとして計算します。",
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(next, collection === "members" ? "メンバーを外しました" : "削除しました");
      }}
    >
      <div className="form-body">
        <strong>{label}</strong>
        <p>{reasons[collection]}</p>
        {before !== after && (
          <p className="notice">
            <Info />
            残りの精算額が{formatYen(before)}から{formatYen(after)}に変わります。
          </p>
        )}
        <p className="hint">この操作は取り消せません。</p>
      </div>
      <Actions busy={busy} onClose={onClose} danger>
        {collection === "members" ? "メンバーを外す" : "削除する"}
      </Actions>
    </form>
  );
}

export function ShareForm({ group }: { group: ExpenseGroup }) {
  const url = window.location.origin + "/g/" + group.id;
  const [failed, setFailed] = useState(false);
  async function share() {
    setFailed(false);
    try {
      await navigator.share({ title: "Hodoki", url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
    }
  }
  return (
    <div className="form-body">
      <p className="notice">
        <Link2 />
        このリンクを知っている人は誰でも閲覧・編集できます。参加者だけに送ってください。
      </p>
      <label className="field">
        「{group.title}」の共有リンク
        <input readOnly value={url} onFocus={(e) => e.target.select()} />
      </label>
      <CopyButton text={url} cl="btn primary">
        共有リンクをコピー
      </CopyButton>
      {typeof navigator.share === "function" && (
        <button className="btn outline" type="button" onClick={share}>
          <Share2 />
          共有先を選ぶ
        </button>
      )}
      {failed && (
        <FormError message="共有画面を開けませんでした。リンクをコピーして、参加者に送ってください。" />
      )}
      <p className="hint">ほかの人が編集した内容は、画面の「更新」で確認できます。</p>
    </div>
  );
}
