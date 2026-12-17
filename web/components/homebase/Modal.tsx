import { useLayoutEffect, useRef, type ReactNode } from "react";
import { motion, useIsPresent, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";

export function Modal({
  title,
  close,
  children,
  sheet = false,
  drawer = false,
  actions,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  sheet?: boolean;
  drawer?: boolean;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  const closing = !useIsPresent() && drawer;
  useLayoutEffect(() => {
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
      className={
        drawer ? "hb-modal hb-drawer" : sheet ? "hb-modal hb-sheet" : "hb-modal"
      }
      aria-label={title}
      data-closing={closing || undefined}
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
        inert={closing}
        initial={
          reduced
            ? false
            : drawer
              ? { x: "100%" }
              : { y: sheet ? "100%" : 10, opacity: 0 }
        }
        animate={{ x: drawer ? "0%" : 0, y: 0, opacity: 1 }}
        exit={
          drawer && !reduced
            ? { x: "100%", transition: { duration: 0.2, ease: "easeIn" } }
            : undefined
        }
        transition={
          drawer
            ? { duration: reduced ? 0 : 0.32, ease: [0.22, 0.8, 0.25, 1] }
            : { type: "spring", stiffness: 440, damping: 40 }
        }
      >
        <header>
          <h2>{title}</h2>
          {actions}
          <button className="hb-icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </header>
        {children}
      </motion.div>
    </dialog>
  );
}
