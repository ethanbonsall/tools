import { Modal } from "@/components/homebase/Modal";

export function ConfirmModal({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      close={() => {
        if (!busy) onCancel();
      }}
    >
      <div className="space-y-5">
        <p className="text-sm leading-relaxed text-muted">{message}</p>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            className="hb-secondary"
            data-focus
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={danger ? "hb-danger hb-danger-solid" : "hb-primary"}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
