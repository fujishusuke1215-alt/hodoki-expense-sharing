import {
  CalendarPlus,
  ChevronDown,
  CircleHelp,
  Edit3,
  FileInput,
  HandCoins,
  Plus,
  ReceiptText,
  Search,
  Settings2,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import type { Activity, Expense, ExpenseGroup } from "../../lib/types";
import {
  formatYen,
  expenseAllocations,
  formatPercent,
  isEven,
  type Ledger,
} from "../../lib/splits";
import { dayLabel, limits } from "../../lib/forms";
import { removalReason } from "../../lib/group-changes";
import { PaymentPair, Person, Select } from "./common";
import type { Editor } from "./editor";

interface ListProps {
  group: ExpenseGroup;
  open: (editor: Editor) => void;
}

function RowActions({
  label,
  edit,
  remove,
  reason,
}: {
  label: string;
  edit: () => void;
  remove: () => void;
  reason?: string;
}) {
  return (
    <div className="row-actions">
      <button
        type="button"
        className="icon-btn"
        aria-label={label + "を編集"}
        title="編集"
        onClick={edit}
      >
        <Edit3 />
      </button>
      <button
        type="button"
        className="icon-btn danger"
        aria-label={label + "を削除"}
        disabled={!!reason}
        title={reason || "削除"}
        onClick={remove}
      >
        <Trash2 />
      </button>
    </div>
  );
}

function SplitDetail({ group, item, open }: { item: Expense } & ListProps) {
  const allocations = expenseAllocations(item, group);
  const shares = item.shares ?? group.shares;
  const even = isEven(shares);
  const count = group.members.filter((m) => shares[m.id] > 0).length;
  return (
    <div className="expense-detail">
      <div className="between">
        <h3>
          {item.shares ? "この明細だけ" : "グループ設定"}・
          {even ? count + "人で均等" : "割合を指定"}
        </h3>
        <RowActions
          label={item.title}
          edit={() => open({ kind: "expense", item })}
          remove={() => open({ kind: "delete", collection: "expenses", item })}
        />
      </div>
      <ul>
        {group.members.map((m) => (
          <li key={m.id}>
            <Person member={m} members={group.members} />
            {!even && <small>{formatPercent(shares[m.id])}</small>}
            <strong>{shares[m.id] === 0 ? "対象外" : formatYen(allocations[m.id])}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExpenseRow({
  item,
  group,
  open,
  activity,
}: { item: Expense; activity?: Activity } & ListProps) {
  const payer = group.members.find((m) => m.id === item.payerId)!;
  const [expanded, setExpanded] = useState(false);
  return (
    <li className="entry">
      <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>
          <div className="entry-info">
            <h3>{item.title}</h3>
            <small>
              {dayLabel(item.date)}
              {activity && " ・ " + activity.title}
            </small>
          </div>
          <div className="entry-payer">
            <Person member={payer} members={group.members} />
            <small>が立て替え</small>
          </div>
          <strong>{formatYen(item.amount)}</strong>
          <ChevronDown aria-hidden="true" />
          <span className="sr-only">内訳と編集</span>
        </summary>
        {expanded && <SplitDetail group={group} item={item} open={open} />}
      </details>
    </li>
  );
}

interface ExpensesProps extends ListProps {
  filter: string;
  setFilter: (id: string) => void;
  add: () => void;
  allowImport: boolean;
}

export function Expenses({ group, open, filter, setFilter, add, allowImport }: ExpensesProps) {
  const [text, setText] = useState("");
  const search = text.trim().normalize("NFKC").toLowerCase();
  const activity = group.activities.find((a) => a.id === filter);
  const people = new Map(group.members.map((m) => [m.id, m.name]));
  const dates = new Map(group.activities.map((a) => [a.id, a]));
  const expenses = group.expenses
    .filter((e) => filter === "all" || (filter === "none" ? !e.eventId : e.eventId === filter))
    .filter(
      (e) =>
        !search ||
        [e.title, people.get(e.payerId), e.date].some((s) =>
          s?.normalize("NFKC").toLowerCase().includes(search),
        ),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <div className="list-tools">
        <div className="search-field">
          <Search />
          <input
            type="search"
            aria-label="立て替えを検索"
            value={text}
            placeholder="明細名・立て替えた人で検索"
            onChange={(e) => setText(e.target.value)}
          />
          {text && (
            <button
              aria-label="検索をクリア"
              type="button"
              className="icon-btn"
              onClick={() => setText("")}
            >
              <X />
            </button>
          )}
        </div>
        {group.activities.length > 0 && (
          <div className="outing-filter">
            <Select
              aria-label="表示する日程"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">すべての日程</option>
              {[...group.activities]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((a) => (
                  <option value={a.id} key={a.id}>
                    {a.title}（{a.date}）
                  </option>
                ))}
              <option value="none">日程なし</option>
            </Select>
            {activity && (
              <RowActions
                label={activity.title}
                edit={() => open({ kind: "activity", item: activity })}
                remove={() => open({ kind: "delete", collection: "activities", item: activity })}
              />
            )}
          </div>
        )}
        <div className="list-actions" role="group" aria-label="日程と立て替えの追加">
          {allowImport && (
            <button type="button" className="link-btn" onClick={() => open({ kind: "import" })}>
              <FileInput />
              CSV取込
            </button>
          )}
          <button type="button" className="link-btn" onClick={() => open({ kind: "activity" })}>
            <CalendarPlus />
            日程を追加
          </button>
          <button className="btn primary small" type="button" onClick={add}>
            <Plus />
            {activity ? "この日の立て替えを追加" : "立て替えを追加"}
          </button>
        </div>
      </div>
      {(filter !== "all" || search) && (
        <div className="filter-status" role="status">
          {activity && (
            <span className="current-outing">
              {dayLabel(activity.date)}　{activity.title}
            </span>
          )}
          <strong>
            表示中の{expenses.length}件　{formatYen(expenses.reduce((sum, e) => sum + e.amount, 0))}
          </strong>
          <small>精算は全日程で計算します。</small>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setText("");
              setFilter("all");
            }}
          >
            絞り込みを解除
          </button>
        </div>
      )}
      {expenses.length ? (
        <ul aria-label="立て替え一覧">
          {expenses.map((e) => (
            <ExpenseRow
              key={e.id}
              item={e}
              group={group}
              open={open}
              activity={dates.get(e.eventId ?? "")}
            />
          ))}
        </ul>
      ) : (
        <div className="list-empty">
          <ReceiptText />
          <h3>
            {search
              ? "該当する立て替えがありません"
              : filter === "none"
                ? "日程を指定していない立て替えはありません"
                : activity
                  ? "この日程に立て替えはありません"
                  : "最初の立て替えを記録しましょう"}
          </h3>
          <p>
            {search
              ? "検索する言葉を変えてみてください。"
              : "食事代や交通費など、誰かがまとめて払った金額を入力します。"}
          </p>
        </div>
      )}
    </>
  );
}

export function PeopleList({ group, ledger, open }: ListProps & { ledger: Ledger }) {
  const [info, setInfo] = useState(false);
  return (
    <>
      <div className="between list-head">
        <button className="link-btn" type="button" onClick={() => open({ kind: "defaults" })}>
          <Settings2 />
          グループの分け方
        </button>
        {group.members.length < limits.members ? (
          <button className="link-btn" type="button" onClick={() => open({ kind: "member" })}>
            <UserPlus />
            メンバーを追加
          </button>
        ) : (
          <small>上限の30人です</small>
        )}
      </div>
      <ul>
        {ledger.balances.map(({ member, paid, owed, sent, received, net }) => {
          const reason = removalReason(group, member.id);
          return (
            <li key={member.id} className="balance-row">
              <div className="balance-main">
                <Person member={member} members={group.members} />
                <b className={net >= 0 ? "plus" : "minus"}>
                  {net === 0
                    ? "精算なし"
                    : (net > 0 ? "受け取る " : "返す ") + formatYen(Math.abs(net))}
                </b>
                <RowActions
                  label={member.name}
                  edit={() => open({ kind: "member", item: member })}
                  reason={reason}
                  remove={() => open({ kind: "delete", collection: "members", item: member })}
                />
              </div>
              <div className="balance-stats">
                <span>
                  立て替え <b>{formatYen(paid)}</b>
                </span>
                <span>
                  負担 <b>{formatYen(owed)}</b>
                </span>
                <span>
                  返した <b>{formatYen(sent)}</b>
                </span>
                <span>
                  受け取った <b>{formatYen(received)}</b>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="link-btn"
        aria-expanded={info}
        onClick={() => setInfo(!info)}
      >
        <CircleHelp />
        残高の計算とメンバーの削除について
      </button>
      {info && (
        <div className="form-body notice">
          <Users />
          <div>
            <p>
              立て替えた額から負担額を引き、すでに返した額を足し、受け取った額を引くと、あといくら受け取るかがわかります。マイナスなら返す側です。
            </p>
            <p>
              立て替えた人、精算記録のある人、1人で全額を負担する人は削除できません。2人以上のメンバーが必要です。
            </p>
          </div>
        </div>
      )}
    </>
  );
}

export function Repayments({ group, open }: ListProps) {
  const [limit, setLimit] = useState(30);
  const sorted = [...group.repayments].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const people = new Map(group.members.map((m) => [m.id, m]));
  return (
    <>
      <div className="between list-head">
        <p className="hint">返したお金は立て替え合計には含みません。</p>
        <button type="button" className="link-btn" onClick={() => open({ kind: "repayment" })}>
          <Plus />
          精算を記録
        </button>
      </div>
      {!sorted.length ? (
        <div className="list-empty">
          <HandCoins />
          <h3>まだ精算の記録はありません</h3>
          <p>実際にお金を返したら、ここに金額を記録できます。</p>
        </div>
      ) : (
        <ul>
          {sorted.slice(0, limit).map((item) => {
            const from = people.get(item.fromId)!;
            const to = people.get(item.toId)!;
            return (
              <li className="repay-row" key={item.id}>
                <div>
                  <PaymentPair from={from} to={to} members={group.members} />
                  <small>
                    {dayLabel(item.date)}
                    {item.note && " ・ " + item.note}
                  </small>
                </div>
                <strong>{formatYen(item.amount)}</strong>
                <RowActions
                  label={from.name + "から" + to.name + "への精算記録"}
                  edit={() => open({ kind: "repayment", item })}
                  remove={() => open({ kind: "delete", item, collection: "repayments" })}
                />
              </li>
            );
          })}
        </ul>
      )}
      {limit < sorted.length && (
        <button type="button" className="link-btn" onClick={() => setLimit((n) => n + 30)}>
          さらに表示
        </button>
      )}
    </>
  );
}
