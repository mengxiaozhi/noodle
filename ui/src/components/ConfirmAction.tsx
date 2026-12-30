import { useId, useRef } from "react";
import type { ReactNode } from "react";
import { useT } from "~/i18n";

export function ConfirmAction({
  children,
  className,
  disabled,
  prompt,
  onClick,
}: {
  children: ReactNode;
  className: string;
  disabled: boolean;
  prompt?: string;
  onClick: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const t = useT();
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={() => {
          if (prompt) {
            ref.current?.showModal();
          } else {
            onClick();
          }
        }}
      >
        {children}
      </button>
      {prompt && (
        <dialog ref={ref} className="confirm-action" aria-labelledby={title}>
          <p id={title}>{prompt}</p>
          <div>
            <button type="button" className="feed-action-btn" onClick={() => ref.current?.close()}>
              {t("Cancel")}
            </button>
            <button
              type="button"
              className="primary-action"
              disabled={disabled}
              onClick={() => {
                ref.current?.close();
                onClick();
              }}
            >
              {children}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
