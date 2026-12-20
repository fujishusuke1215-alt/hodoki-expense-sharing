import { useEffect, useId, useRef, useState } from "react";
import { Download, Ellipsis, FileInput } from "lucide-react";

type Props = {
  disabled: boolean;
  onImport?: () => void;
  onExport: () => void;
};

export function GroupTools({ disabled, onImport, onExport }: Props) {
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [expanded]);

  function close() {
    setExpanded(false);
    // The dialog should return focus to the persistent button, not a hidden action.
    trigger.current?.focus({ preventScroll: true });
  }

  function choose(action: () => void) {
    close();
    action();
  }

  return (
    <div
      ref={root}
      className="group-tools"
      onKeyDown={(e) => {
        if (e.key === "Escape" && expanded) {
          e.preventDefault();
          close();
        }
      }}
    >
      <button
        type="button"
        className="icon-btn"
        ref={trigger}
        title="その他"
        aria-label="その他"
        aria-controls={panelId}
        aria-expanded={expanded}
        disabled={disabled}
        onClick={(e) => {
          e.currentTarget.focus({ preventScroll: true });
          setExpanded(!expanded);
        }}
      >
        <Ellipsis aria-hidden="true" />
      </button>
      <div
        role="group"
        aria-label="CSVの操作"
        className="group-actions"
        id={panelId}
        hidden={!expanded}
      >
        {onImport && (
          <button type="button" aria-haspopup="dialog" onClick={() => choose(onImport)}>
            <FileInput aria-hidden="true" />
            CSV取込
          </button>
        )}
        <button type="button" aria-haspopup="dialog" onClick={() => choose(onExport)}>
          <Download aria-hidden="true" />
          CSV出力
        </button>
      </div>
    </div>
  );
}
