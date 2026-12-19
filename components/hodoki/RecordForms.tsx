import { useMemo, useState, type FormEvent } from "react";
import { Info } from "lucide-react";
import { limits, parseYen, today } from "../../lib/forms";
import { updateRow } from "../../lib/group-changes";
import { calculateLedger, formatYen, keptRemainder } from "../../lib/splits";
import type { Expense, Repayment, ExpenseGroup } from "../../lib/types";
import { Actions, DayField, FormError, MoneyField, Select } from "./common";
import type { Editor, SaveForm } from "./editor";
import { SplitFields, useSplit } from "./SplitFields";

const amountMessage = "金額は1円から1億円まで、整数で入力してください。";

function PersonField({
  group,
  label,
  value,
  onChange,
}: {
  group: ExpenseGroup;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="field">
      {label}
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {group.members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </Select>
    </label>
  );
}

export function ExpenseForm({
  item,
  activityId,
  group,
  onSave,
  onClose,
  busy,
}: SaveForm & Extract<Editor, { kind: "expense" }>) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [payerId, setPayer] = useState(item?.payerId ?? group.members[0].id);
  const [eventId, setEvent] = useState(item ? (item.eventId ?? "") : (activityId ?? ""));
  const [date, setDate] = useState(
    () => item?.date ?? group.activities.find((a) => a.id === activityId)?.date ?? today(),
  );
  const [error, setError] = useState("");
  const split = useSplit(group, item?.shares ?? null);
  const yen = parseYen(amount);
  const remainderTo = keptRemainder(item, yen ?? 0, split.shares);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("何に使ったか入力してください。");
    if (!yen) return setError(amountMessage);
    if (split.problem) return setError(split.problem);
    if (!item && group.expenses.length >= limits.expenses)
      return setError("立て替えは500件までです。新しいグループを作ってください。");
    const expense: Expense = {
      id: item?.id ?? crypto.randomUUID(),
      title: title.trim(),
      amount: yen,
      payerId,
      date,
      eventId: eventId || null,
      shares: split.shares,
      remainderTo,
    };
    onSave(
      { ...group, expenses: updateRow(group.expenses, expense) },
      item ? "立て替えを変更しました" : "立て替えを追加しました",
    );
  }

  return (
    <form onSubmit={submit} onChange={() => setError("")}>
      <div className="form-body">
        <label className="field">
          何に使った？
          <input
            value={title}
            data-initial
            onChange={(e) => setTitle(e.target.value)}
            maxLength={limits.title}
            placeholder="例：みんなの昼食"
            required
          />
        </label>
        <div className="form-pair">
          <MoneyField value={amount} onChange={setAmount} />
          <PersonField group={group} label="立て替えた人" value={payerId} onChange={setPayer} />
        </div>
        <div className="form-pair">
          <DayField value={date} label="支払日" onChange={setDate} />
          {group.activities.length > 0 && (
            <label className="field">
              日程
              <Select value={eventId} onChange={(e) => setEvent(e.target.value)}>
                <option value="">指定しない</option>
                {group.activities.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}（{a.date}）
                  </option>
                ))}
              </Select>
            </label>
          )}
        </div>
        <SplitFields split={split} amount={yen ?? 0} remainderTo={remainderTo} />
        {item?.remainderTo && !remainderTo && (
          <p className="hint">金額や負担する人を変えると、この明細の端数を計算し直します。</p>
        )}
        <FormError message={error} />
      </div>
      <Actions busy={busy} onClose={onClose} disabled={!!split.problem}>
        {item ? "変更を保存" : "立て替えを保存"}
      </Actions>
    </form>
  );
}

export function RepaymentForm({
  item,
  suggestion,
  group,
  onSave,
  onClose,
  busy,
}: SaveForm & Extract<Editor, { kind: "repayment" }>) {
  const source = item ?? suggestion;
  const [fromId, setFrom] = useState(source?.fromId ?? group.members[0].id);
  const [toId, setTo] = useState(source?.toId ?? group.members[1].id);
  const [amount, setAmount] = useState(
    source && source.amount <= limits.amount ? String(source.amount) : "",
  );
  const [date, setDate] = useState(() => item?.date ?? today());
  const [note, setNote] = useState(item?.note ?? "");
  const [error, setError] = useState("");
  const balances = useMemo(
    () =>
      calculateLedger({
        ...group,
        repayments: item ? group.repayments.filter((r) => r.id !== item.id) : group.repayments,
      }).balances,
    [group, item],
  );
  const sender = balances.find((row) => row.member.id === fromId)!;
  const receiver = balances.find((row) => row.member.id === toId)!;
  const yen = parseYen(amount);
  const canOffset = Math.max(0, Math.min(-sender.net, receiver.net));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!yen) return setError(amountMessage);
    if (fromId === toId) return setError("返した人と受け取った人は別のメンバーを選んでください。");
    if (!item && group.repayments.length >= limits.repayments)
      return setError("精算記録は10,000件までです。");
    const repayment: Repayment = {
      id: item?.id ?? crypto.randomUUID(),
      amount: yen,
      fromId,
      toId,
      date,
      note: note.trim(),
    };
    onSave(
      { ...group, repayments: updateRow(group.repayments, repayment) },
      item ? "精算記録を変更しました" : "返した金額を記録しました",
    );
  }

  return (
    <form onSubmit={submit} onChange={() => setError("")}>
      <div className="form-body">
        <p className="notice">
          <Info />
          実際に返した金額だけを記録します。この操作でお金は送られません。
        </p>
        <div className="form-pair">
          <PersonField group={group} label="返した人" value={fromId} onChange={setFrom} />
          <PersonField group={group} label="受け取った人" value={toId} onChange={setTo} />
        </div>
        <MoneyField value={amount} onChange={setAmount} focus />
        {yen && fromId !== toId && (
          <p
            className={yen > canOffset ? "payment-preview warning" : "payment-preview"}
            role="status"
          >
            {yen > canOffset
              ? "この2人の間で精算できる金額を超えています。お金を返した方向と金額を確認してください。"
              : yen === -sender.net
                ? sender.member.name + "の残高は0円になります。"
                : sender.member.name +
                  "があとで返す金額は" +
                  formatYen(-sender.net - yen) +
                  "です。"}
          </p>
        )}
        <p className="hint">
          {source && source.amount > limits.amount
            ? "1件につき1億円までです。実際に返した金額を分けて記録してください。"
            : "一部だけ返した場合は、その金額に変更してください。"}
        </p>
        <DayField value={date} label="返した日" onChange={setDate} />
        <label className="field">
          メモ（任意）
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="例：帰りの駅で現金で渡した"
            maxLength={limits.note}
          />
        </label>
        <FormError message={error} />
      </div>
      <Actions onClose={onClose} busy={busy}>
        {item ? "変更を保存" : "精算記録を保存"}
      </Actions>
    </form>
  );
}
