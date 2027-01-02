import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  animate,
  motion,
  useIsPresent,
  useReducedMotion,
} from "framer-motion";
import { X } from "lucide-react";

export function Modal({
  title,
  close,
  children,
  sheet = false,
  drawer = false,
  wide = false,
  actions,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  sheet?: boolean;
  drawer?: boolean;
  wide?: boolean;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyWrapRef = useRef<HTMLDivElement>(null);
  const bodyInnerRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const closing = !useIsPresent() && drawer;

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const initialFocus = dialog.querySelector<HTMLElement>("[data-focus]");
    if (initialFocus) {
      initialFocus.focus();
    } else if (drawer || sheet) {
      dialog.focus({ preventScroll: true });
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, [drawer, sheet]);

  // Smoothly animate modal body height whenever content size changes
  useEffect(() => {
    if (drawer || sheet || reduced) return;
    const outer = bodyWrapRef.current;
    const inner = bodyInnerRef.current;
    if (!outer || !inner || typeof ResizeObserver === "undefined") return;

    let currentHeight: number | null = null;
    let controls: { stop: () => void } | null = null;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const targetHeight = Math.round(entry.contentRect.height);
      if (currentHeight === null) {
        currentHeight = targetHeight;
        return;
      }
      const fromHeight = controls
        ? outer.getBoundingClientRect().height
        : currentHeight;
      if (Math.abs(targetHeight - fromHeight) < 2) return;

      controls?.stop();
      outer.style.height = `${fromHeight}px`;
      outer.style.overflow = "hidden";

      controls = animate(fromHeight, targetHeight, {
        duration: 0.24,
        ease: [0.22, 1, 0.36, 1],
        onUpdate: (latest) => {
          outer.style.height = `${latest}px`;
        },
        onComplete: () => {
          controls = null;
          currentHeight = targetHeight;
          outer.style.height = "auto";
          outer.style.overflow = "visible";
        },
      });
      currentHeight = targetHeight;
    });

    ro.observe(inner);
    return () => {
      ro.disconnect();
      controls?.stop();
      outer.style.height = "auto";
      outer.style.overflow = "visible";
    };
  }, [drawer, sheet, reduced]);

  return (
    <dialog
      ref={ref}
      className={
        drawer
          ? "hb-modal hb-drawer"
          : sheet
            ? "hb-modal hb-sheet"
            : wide
              ? "hb-modal hb-modal-wide"
              : "hb-modal"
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
              : sheet
                ? { y: "100%" }
                : { y: 8, scale: 0.97, opacity: 0 }
        }
        animate={
          drawer
            ? { x: "0%" }
            : sheet
              ? { y: "0%" }
              : { y: 0, scale: 1, opacity: 1 }
        }
        exit={
          drawer && !reduced
            ? { x: "100%", transition: { duration: 0.2, ease: "easeIn" } }
            : sheet && !reduced
              ? { y: "100%", transition: { duration: 0.2, ease: "easeIn" } }
              : !reduced
                ? { y: 6, scale: 0.98, opacity: 0, transition: { duration: 0.16, ease: "easeIn" } }
                : undefined
        }
        transition={
          drawer || sheet
            ? { duration: reduced ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }
            : { duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }
        }
      >
        <header>
          <h2>{title}</h2>
          {actions}
          <button
            className="hb-icon"
            onClick={close}
            aria-label="Close"
            data-tip="Close"
          >
            <X />
          </button>
        </header>
        <div ref={bodyWrapRef} style={{ overflow: "visible" }}>
          <div ref={bodyInnerRef}>{children}</div>
        </div>
      </motion.div>
    </dialog>
  );
}
