import { useEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";

export function Modal({
  title,
  close,
  children,
  sheet = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  sheet?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-focus]")?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={sheet ? "hb-modal hb-sheet" : "hb-modal"}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <motion.div
        className="hb-dialog"
        initial={reduced ? false : { y: sheet ? "100%" : 10, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 440, damping: 40 }}
      >
        <header>
          <h2>{title}</h2>
          <button className="hb-icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </header>
        {children}
      </motion.div>
    </dialog>
  );
}
