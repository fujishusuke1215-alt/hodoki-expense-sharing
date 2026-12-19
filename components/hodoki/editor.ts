import type { Activity, Expense, ExpenseGroup, Member, Repayment } from "../../lib/types";

export type Editor =
  | { kind: "expense"; item?: Expense; activityId?: string }
  | {
      kind: "repayment";
      item?: Repayment;
      suggestion?: Pick<Repayment, "amount" | "fromId" | "toId">;
    }
  | { kind: "defaults" }
  | { kind: "import" }
  | { kind: "member"; item?: Member }
  | { kind: "activity"; item?: Activity }
  | { kind: "title" }
  | { kind: "share" }
  | {
      kind: "delete";
      item: Expense | Repayment | Member | Activity;
      collection: "expenses" | "repayments" | "members" | "activities";
    }
  | { kind: "reset" };

export interface SaveForm {
  group: ExpenseGroup;
  onClose: () => void;
  busy: boolean;
  onSave: (group: ExpenseGroup, message: string) => void;
}
