import { useState } from "react";
import { Check } from "lucide-react";
import { parsePercent } from "../../lib/forms";
import {
  expenseAllocations,
  equalShares,
  evenlyAmongAll,
  formatPercent,
  formatYen,
  isEven,
  toPercentages,
  type Shares,
} from "../../lib/splits";
import type { ExpenseGroup } from "../../lib/types";
import { Person } from "./common";

type Mode = "group" | "even" | "custom";
// A new expense has no saved split yet. A stored null is an explicit link
// to the group's percentages and must survive reopening an old expense.
export function useSplit(
  group: ExpenseGroup,
  initial: Shares | null | undefined,
  defaults = false,
) {
  const { members } = group;
  const ids = members.map((m) => m.id);
  const start = initial ?? group.shares;
  const [mode, setMode] = useState<Mode>(() => {
    if (initial === undefined) return "even";
    if (initial === null) return "group";
    const even = defaults ? evenlyAmongAll(initial) : isEven(initial);
    return even ? "even" : "custom";
  });
  const [selected, setSelected] = useState(() => ids.filter((id) => start[id] > 0));
  const [input, setInput] = useState<Record<string, string>>(() => {
    const rounded = toPercentages(start, members);
    return Object.fromEntries(ids.map((id) => [id, String(rounded[id])]));
  });
  const values = ids.map((id) => parsePercent(input[id]));
  const total = values.reduce<number>((sum, n) => sum + (n ?? 0), 0);
  const valid = values.every((n) => n !== null);
  let shares: Shares | null = null;
  let problem = "";
  if (mode === "custom") {
    if (!valid) problem = "0〜100の数字を小数第2位までで入力してください。";
    else if (total !== 10000)
      problem =
        total > 10000
          ? `${(total - 10000) / 100}% 多くなっています。`
          : `あと ${(10000 - total) / 100}% を割り当ててください。`;
    else shares = Object.fromEntries(ids.map((id, i) => [id, values[i]! / 100]));
  } else if (mode === "even") {
    if (!selected.length) problem = "分ける人を1人以上選んでください。";
    else shares = equalShares(ids, selected);
  }
  function selectMode(m: Mode) {
    if (defaults && m === "even") setSelected(ids);
    setMode(m);
  }
  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((key) => key !== id) : [...current, id],
    );
  }
  return {
    group,
    mode,
    selectMode,
    shares,
    problem,
    defaults,
    selected,
    toggle,
    total,
    input,
    setInput,
    valid,
  };
}

export function SplitFields({
  split,
  amount = 0,
  remainderTo,
}: {
  split: ReturnType<typeof useSplit>;
  amount?: number;
  remainderTo?: string[];
}) {
  const {
    group,
    mode,
    selectMode,
    shares,
    problem,
    defaults,
    selected,
    toggle,
    total,
    input,
    setInput,
    valid,
  } = split;
  const { members } = group;
  const display = shares ?? group.shares;
  const allocations =
    amount && !problem ? expenseAllocations({ amount, shares, remainderTo }, group) : null;
  const options: { mode: Mode; label: string }[] = defaults
    ? [
        { mode: "even", label: "全員で均等" },
        { mode: "custom", label: "割合を指定" },
      ]
    : [
        { mode: "even", label: "参加者を選ぶ" },
        { mode: "custom", label: "割合を指定" },
        { mode: "group", label: "グループ設定" },
      ];
  const allEven = evenlyAmongAll(group.shares);
  return (
    <fieldset className="split-fields">
      <legend>{defaults ? "今後の分け方" : "この支払いの分け方"}</legend>
      <div className="switcher">
        {options.map((option) => (
          <button
            type="button"
            key={option.mode}
            aria-pressed={mode === option.mode}
            onClick={() => selectMode(option.mode)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {mode === "group" && (
        <p className="hint">
          {allEven ? `${members.length}人で均等に割ります。` : "グループの割合を使います。"}
          後からグループ設定を変えると、この明細にも反映できます。
        </p>
      )}
      {mode === "even" && !defaults && selected.length > 0 && (
        <p className="hint">
          {selected.length === 1
            ? "選んだ1人が全額を負担します。"
            : selected.length + "人で均等に割ります。支払った人も外せます。"}
        </p>
      )}
      {mode === "custom" && (
        <div className="ratio-total">
          <span className={problem ? "warn" : ""} aria-live="polite">
            {valid ? `合計 ${total / 100}%` : "割合を確認してください"}
          </span>
          {!problem && <Check size={18} />}
          {valid && problem && <small>{problem}</small>}
        </div>
      )}
      {(mode !== "group" || allocations || !allEven) && (
        <div className="allocation-list">
          {members.map((m) => {
            const person = <Person member={m} members={members} />;
            return (
              <div className="allocation" key={m.id}>
                {mode === "even" && !defaults ? (
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(m.id)}
                      aria-label={m.name + "を含める"}
                      onChange={() => toggle(m.id)}
                    />
                    {person}
                  </label>
                ) : (
                  person
                )}
                {mode === "custom" ? (
                  <span className="percent">
                    <input
                      aria-label={m.name + "の割合"}
                      inputMode="decimal"
                      value={input[m.id]}
                      onChange={(e) => setInput({ ...input, [m.id]: e.target.value })}
                      onFocus={(e) => e.target.select()}
                      maxLength={6}
                    />
                    %
                  </span>
                ) : mode === "group" && !allEven ? (
                  <small>{formatPercent(display[m.id])}</small>
                ) : null}
                {allocations && <strong>{formatYen(allocations[m.id])}</strong>}
              </div>
            );
          })}
        </div>
      )}
      {((!valid && mode === "custom") || mode === "even") && problem && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
    </fieldset>
  );
}
