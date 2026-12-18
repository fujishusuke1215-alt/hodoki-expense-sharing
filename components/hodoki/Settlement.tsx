import { Check, Coins, HandCoins, Plus, ReceiptText, SlidersHorizontal } from "lucide-react";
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
  return (
    <div className="summary">
      <section className="summary-total">
        <div>
          <h2>
            <ReceiptText />
            立て替え合計
          </h2>
          <strong className={ledger.total >= 1_000_000 ? "long-total" : undefined}>
            {formatYen(ledger.total)}
          </strong>
          <p>全日程・明細{group.expenses.length}件</p>
        </div>
        <button type="button" onClick={() => open({ kind: "defaults" })}>
          <SlidersHorizontal />
          グループの分け方<b>{even ? "均等" : "割合指定"}</b>
        </button>
      </section>
      <section className="summary-plan" aria-labelledby="plan-title">
        <div className="between">
          <h2 id="plan-title">
            {empty ? "精算のしかた" : ledger.outstanding ? "これからの精算" : "精算完了"}
          </h2>
          {!empty && (
            <CopyButton text={settlementNote(group.title, ledger)} cl="link-btn">
              精算メモをコピー
            </CopyButton>
          )}
        </div>
        {empty ? (
          <div className="plan-empty">
            <Coins />
            <p>立て替えを追加すると、ここに返す人と受け取る人、金額が表示されます。</p>
          </div>
        ) : ledger.outstanding ? (
          <ul className="plan-list">
            {ledger.settlements.map(({ from, to, amount }) => (
              <li key={from.id + ":" + to.id}>
                <PaymentPair from={from} to={to} members={group.members} />
                <b>{formatYen(amount)}</b>
                <button
                  className="btn small record"
                  type="button"
                  aria-label={`${from.name}から${to.name}への精算を記録`}
                  onClick={() =>
                    open({
                      kind: "repayment",
                      suggestion: { fromId: from.id, toId: to.id, amount },
                    })
                  }
                >
                  精算を記録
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
        <div className="plan-bottom">
          {ledger.outstanding > 0 && (
            <p>
              残り <b>{formatYen(ledger.outstanding)}</b>・{ledger.settlements.length}件
            </p>
          )}
          <button className="link-btn" type="button" onClick={() => open({ kind: "repayment" })}>
            {ledger.outstanding ? <Plus /> : <HandCoins />}
            {ledger.outstanding ? "別の精算を記録" : "精算を記録"}
          </button>
        </div>
      </section>
    </div>
  );
}
