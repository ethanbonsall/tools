import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Trash2, X } from "lucide-react";
import s from "@/styles/deleteConfirm.module.css";

export function DeleteConfirm({
  label,
  armed,
  setArmed,
  disabled,
  onConfirm,
  children,
}: {
  label: string;
  armed: boolean;
  setArmed: (armed: boolean) => void;
  disabled: boolean;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <div className={s.deleteControl}>
      <div className={s.deletePill} data-armed={armed || undefined}>
        <AnimatePresence initial={false}>
          {armed && (
            <motion.div
              key="delete-lead"
              className={s.deletePillLead}
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: "auto", opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className={s.deletePillLeadInner}>
                <span className={s.deletePrompt}>Delete?</span>
                {children || (
                  <button
                    type="button"
                    className={s.pillCheckBtn}
                    aria-label="Confirm delete"
                    data-tip="Confirm delete"
                    disabled={disabled}
                    onClick={onConfirm}
                  >
                    <Check size={12} />
                  </button>
                )}
                <button
                  type="button"
                  className={s.pillCancelBtn}
                  aria-label="Cancel delete"
                  data-tip="Cancel"
                  onClick={() => setArmed(false)}
                >
                  <X size={12} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <button
          type="button"
          className={s.deleteTrigger}
          aria-label={armed ? "Cancel delete" : label}
          data-tip={armed ? "Cancel delete" : label}
          disabled={disabled}
          onClick={() => setArmed(!armed)}
        >
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}
