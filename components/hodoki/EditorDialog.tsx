import type { ExpenseGroup } from "../../lib/types";
import { Actions, Dialog, FormError } from "./common";
import type { Editor, SaveForm } from "./editor";
import { ExpenseForm, RepaymentForm } from "./RecordForms";
import { CsvImportForm } from "./CsvImport";
import { DefaultsForm, DeleteForm, LabelForm, MemberForm, ShareForm } from "./SettingsForms";

function editorTitle(editor: Editor) {
  switch (editor.kind) {
    case "import":
      return "CSVから日程を追加";
    case "expense":
      return editor.item ? "立て替えを編集" : "立て替えを追加";
    case "repayment":
      return editor.item ? "精算記録を編集" : "精算を記録";
    case "defaults":
      return "グループの分け方";
    case "member":
      return editor.item ? "メンバーを編集" : "メンバーを追加";
    case "activity":
      return editor.item ? "日程を編集" : "日程を追加";
    case "title":
      return "グループ名を変更";
    case "share":
      return "グループを共有";
    case "delete":
      return {
        expenses: "立て替えを削除しますか？",
        activities: "日程を削除しますか？",
        members: "メンバーを外しますか？",
        repayments: "精算記録を削除しますか？",
      }[editor.collection];
    case "reset":
      return "サンプルを元に戻しますか？";
  }
}

function Contents({
  editor,
  onReset,
  ...props
}: { editor: Editor; onReset: () => void } & SaveForm) {
  switch (editor.kind) {
    case "import":
      return <CsvImportForm {...props} />;
    case "expense":
      return <ExpenseForm {...props} {...editor} />;
    case "repayment":
      return <RepaymentForm {...props} {...editor} />;
    case "defaults":
      return <DefaultsForm {...props} />;
    case "member":
      return <MemberForm {...props} {...editor} />;
    case "activity":
    case "title":
      return <LabelForm editor={editor} {...props} />;
    case "share":
      return <ShareForm group={props.group} />;
    case "delete":
      return <DeleteForm {...props} {...editor} />;
    case "reset":
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onReset();
          }}
        >
          <div className="form-body">
            <p>サンプルで試した変更をすべて取り消します。共有グループには影響しません。</p>
          </div>
          <Actions onClose={props.onClose} busy={props.busy}>
            元に戻す
          </Actions>
        </form>
      );
  }
}

interface EditorDialogProps extends SaveForm {
  editor: Editor;
  onReset: () => void;
  error: string;
  conflict: ExpenseGroup | null;
}

export default function EditorDialog({ editor, conflict, error, ...props }: EditorDialogProps) {
  return (
    <Dialog
      title={editorTitle(editor)}
      wide={editor.kind === "expense" || editor.kind === "defaults" || editor.kind === "import"}
      onClose={props.onClose}
      busy={props.busy}
    >
      {(error || conflict) && (
        <div
          className="dialog-notice"
          ref={(node) => {
            node?.scrollIntoView({ block: "nearest" });
          }}
        >
          <FormError message={error} />
          {conflict && (
            <>
              <p>入力内容は下に残しています。閉じると入力内容を破棄して最新版を表示します。</p>
              <button type="button" className="btn outline" onClick={props.onClose}>
                閉じて最新版を表示
              </button>
            </>
          )}
        </div>
      )}
      <div inert={props.busy || !!conflict}>
        <Contents {...props} editor={editor} />
      </div>
    </Dialog>
  );
}
