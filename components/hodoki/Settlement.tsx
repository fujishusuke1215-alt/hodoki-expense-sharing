import { Check, ChevronRight, Coins, HandCoins, SlidersHorizontal } from "lucide-react";
import { formatYen, evenlyAmongAll, settlementNote, type Ledger } from "../../lib/splits";
import type { ExpenseGroup } from "../../lib/types";
import { CopyButton, PaymentPair } from "./common";
import type { Editor } from "./editor";

export function Settlement({
  group,
  ledger,
  open,
}: {
  group: ExpenseGroup;
  ledger: Ledger;
  open: (editor: Editor) => void;
}) {
  const even = evenlyAmongAll(group.shares);
  const empty = !group.expenses.length && !group.repayments.length;
  const outstanding = formatYen(ledger.outstanding);
  return (
    <div className="summary">
      <section className="summary-amounts" aria-label="全日程の集計">
        <h2>残りの精算額</h2>
        <b
          className="plan-bottom"
          style={{ fontSize: `min(var(--amount-size), ${145 / outstanding.length}cqi)` }}
        >
          {outstanding}
        </b>
        <div className="summary-total">
          <h2>立て替え合計</h2>
          <strong>{formatYen(ledger.total)}</strong>
          <span>全日程・明細{group.expenses.length}件</span>
        </div>
      </section>
      <section className="summary-plan" aria-labelledby="plan-title">
        <h2
          id="plan-title"
          className={ledger.outstanding && ledger.settlements.length < 4 ? "plan-title" : undefined}
        >
          {empty ? (
            "精算のしかた"
          ) : ledger.outstanding ? (
            <>
              これからの精算 <small>{ledger.settlements.length}件</small>
            </>
          ) : (
            "精算完了"
          )}
        </h2>
        {empty ? (
          <div className="plan-empty">
            <Coins />
            <p>立て替えを追加すると、ここに返す人と受け取る人、金額が表示されます。</p>
          </div>
        ) : ledger.outstanding ? (
          <ul className="plan-list">
            {ledger.settlements.map(({ from, to, amount }) => (
              <li key={from.id + ":" + to.id}>
                <button
                  className="record"
                  type="button"
                  aria-label={`${from.name}から${to.name}への精算を記録　${formatYen(amount)}`}
                  aria-haspopup="dialog"
                  onClick={() =>
                    open({
                      kind: "repayment",
                      suggestion: { fromId: from.id, toId: to.id, amount },
                    })
                  }
                >
                  <PaymentPair from={from} to={to} members={group.members} />
                  <b>{formatYen(amount)}</b>
                  <span className="record-label">精算を記録</span>
                  <ChevronRight aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="plan-empty">
            <Check />
            <p>残りの精算はありません。返した金額を含めて全員の残高が0円です。</p>
          </div>
        )}
        <div className="plan-actions">
          <button
            className="link-btn"
            type="button"
            onClick={() => open({ kind: "defaults" })}
            aria-label={`グループの分け方（${even ? "均等" : "割合指定"}）`}
          >
            <SlidersHorizontal />
            分け方
            <span className="split-kind">{even ? "均等" : "割合指定"}</span>
          </button>
          {!empty && (
            <CopyButton text={settlementNote(group.title, ledger)} cl="link-btn">
              精算メモをコピー
            </CopyButton>
          )}
          <button className="link-btn" type="button" onClick={() => open({ kind: "repayment" })}>
            <HandCoins />
            {ledger.outstanding ? "別の精算を記録" : "精算を記録"}
          </button>
        </div>
      </section>
    </div>
  );
}
