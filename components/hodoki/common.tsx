import { ArrowRight, Check, ChevronDown, CircleAlert, Copy, X } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from "react";
import type { Member } from "../../lib/types";
import { limits } from "../../lib/forms";

// Use document navigation between notebooks, the sample and home. A session
// must never reuse another group's state or prefetch an editable link.
export const homePath = "/";
export function Logo() {
  return (
    <a className="brand" href={homePath} aria-label="Hodoki ホーム">
      <i aria-hidden="true" />
      hodoki<span>.</span>
    </a>
  );
}

export function Header({ children }: { children: ReactNode }) {
  return (
    <header className="bar">
      <div className="wrap bar-content">
        <Logo />
        <nav aria-label="メインメニュー">{children}</nav>
      </div>
    </header>
  );
}

export function Dialog({
  title,
  children,
  onClose,
  busy = false,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  // Close while the dialog is still mounted so the browser restores focus to its trigger.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const focus = dialog.querySelector<HTMLElement>("[data-initial]");
    focus?.focus({ preventScroll: true });
    return () => {
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      className={wide ? "dialog-wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className="dialog-head">
        <h2 id={heading}>{title}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label="閉じる"
          onClick={onClose}
          disabled={busy}
        >
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function FormError({ message }: { message?: string }) {
  return message ? (
    <p className="error" role="alert">
      <CircleAlert size={18} />
      {message}
    </p>
  ) : null;
}

export function Actions({
  busy,
  onClose,
  children,
  danger = false,
  disabled = false,
}: {
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="actions">
      <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
        キャンセル
      </button>
      <button
        type="submit"
        className={danger ? "btn destructive" : "btn primary"}
        disabled={busy || disabled}
      >
        {busy ? "保存中…" : children}
      </button>
    </div>
  );
}

export function CopyButton({
  text,
  children,
  cl = "btn outline",
}: {
  text: string;
  children: ReactNode;
  cl?: string;
}) {
  const [state, setState] = useState<"copied" | "error" | "">("");
  useEffect(() => {
    if (state === "copied") {
      const timeout = window.setTimeout(() => setState(""), 2500);
      return () => window.clearTimeout(timeout);
    }
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("error");
    }
  }
  return (
    <>
      <button className={cl} type="button" onClick={copy} aria-live="polite">
        {state === "copied" ? (
          <>
            <Check />
            コピーしました
          </>
        ) : (
          <>
            <Copy />
            {children}
          </>
        )}
      </button>
      {state === "error" && (
        <Dialog title="手動でコピー" onClose={() => setState("")}>
          <div className="form-body">
            <p>自動でコピーできませんでした。下のテキストを選んでコピーしてください。</p>
            <textarea
              readOnly
              rows={5}
              aria-label="コピーする内容"
              value={text}
              onFocus={(e) => e.currentTarget.select()}
              data-initial
            />
          </div>
        </Dialog>
      )}
    </>
  );
}

export function Select({ children, ...props }: ComponentProps<"select">) {
  return (
    <span className="select">
      <select {...props}>{children}</select>
      <ChevronDown size={17} aria-hidden="true" />
    </span>
  );
}

export function DayField({
  value,
  onChange,
  label = "日付",
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  return (
    <label className="field">
      {label}
      <input
        type="date"
        value={value}
        min="0001-01-01"
        max="9999-12-31"
        required
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function MoneyField({
  value,
  onChange,
  focus = false,
}: {
  value: string;
  onChange: (s: string) => void;
  focus?: boolean;
}) {
  return (
    <label className="field">
      金額（円）
      <span className="money-field">
        <span aria-hidden="true">¥</span>
        <input
          inputMode="numeric"
          data-initial={focus || undefined}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0"
          required
          maxLength={20}
        />
      </span>
    </label>
  );
}

export function NameField({
  name,
  setName,
  label = "表示名",
  placeholder = "ニックネーム",
}: {
  name: string;
  setName: (value: string) => void;
  label?: string;
  placeholder?: string;
}) {
  return (
    <label className="field">
      {label}
      <input
        data-initial
        required
        maxLength={limits.name}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

export function Avatar({ member, members }: { member: Member; members: Member[] }) {
  const portrait = ["haru", "sota", "mio"].indexOf(member.id);
  if (portrait !== -1)
    return <span aria-hidden="true" className={"avatar portrait friend-" + portrait} />;
  const index = members.findIndex((m) => m.id === member.id);
  return (
    <span aria-hidden="true" className={`avatar color-${index % 6}`}>
      {Array.from(member.name)[0]}
    </span>
  );
}

export function Person({ member, members }: { member: Member; members: Member[] }) {
  return (
    <span className="person">
      <Avatar member={member} members={members} />
      <b>{member.name}</b>
    </span>
  );
}

export function PaymentPair({
  from,
  to,
  members,
}: {
  from: Member;
  to: Member;
  members: Member[];
}) {
  // On narrow screens, keep the direction beside each long name.
  if (Array.from(from.name + to.name).length > 10) {
    return (
      <div className="pair-lines">
        <b>{from.name}</b>
        <span>から</span>
        <b>{to.name}</b>
        <span>へ</span>
      </div>
    );
  }
  return (
    <div className="plan-names">
      <Person member={from} members={members} />
      <span className="sr-only">から</span>
      <ArrowRight aria-hidden="true" className="direction" />
      <Person member={to} members={members} />
      <span className="sr-only">に</span>
    </div>
  );
}

export function People({ members }: { members: Member[] }) {
  return (
    <span className="people">
      {members.slice(0, 5).map((m) => (
        <Avatar member={m} members={members} key={m.id} />
      ))}
      <span>{members.length}人</span>
    </span>
  );
}

export function Help() {
  return (
    <div className="help-list form-body">
      <section>
        <h3>一緒に使うには？</h3>
        <p>
          グループを作り、右上の「共有」でリンクをコピーして、参加者に送ります。リンクを知る人は誰でも内容を見たり変更したりできます。名前はニックネームを使い、SNSでの公開は避けてください。
        </p>
      </section>
      <section>
        <h3>途中から合流した人がいるときは？</h3>
        <p>
          「立て替えを追加」で「参加者を選ぶ」を押すと、その場にいた人だけで割れます。「割合を指定」なら、例えば大人2人と子ども1人で40%、40%、20%にもできます。
        </p>
      </section>
      <section>
        <h3>お金を返したら？</h3>
        <p>
          現金や送金アプリで返した後に「精算を記録」を押します。一部だけ返したときは金額を変更してください。残りの金額を計算し直します。Hodokiからお金は送られません。
        </p>
      </section>
      <section>
        <h3>同じメンバーでまた出かけたら？</h3>
        <p>
          「日程を追加」で次の集まりを登録できます。日程ごとに支出を見返せます。精算には全日程の立て替えと、これまでに返したお金を使います。
        </p>
      </section>
    </div>
  );
}
