import { toast } from "sonner";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

type Action =
  | "login"
  | "signup"
  | "verify"
  | "recover"
  | "reset_password"
  | "change_password"
  | "delete_account";
type Api = {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};
declare global {
  interface Window {
    turnstile?: Api;
  }
}

function verificationToast(
  action: Action,
  message = "Security check failed. Please try again.",
) {
  toast.error(message, {
    id: "security-" + action,
    toasterId: action === "delete_account" ? "account-delete" : undefined,
  });
}

function Challenge({
  action,
  update,
  widgetIdRef,
}: {
  action: Action;
  update: (action: Action, token: string) => void;
  widgetIdRef: React.MutableRefObject<string | null>;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed)
      verificationToast(
        action,
        "Cloudflare couldn’t verify this browser. Retry the check or reload the page.",
      );
  }, [failed, action]);
  useEffect(() => {
    const api = window.turnstile;
    if (!ready || !api || !element.current) return;
    let live = true;
    const clear = () => {
      if (live) update(action, "");
    };
    const fail = () => {
      if (live) {
        clear();
        setInteractive(false);
        setFailed(true);
      }
    };
    const local =
      process.env.NODE_ENV === "development" &&
      ["localhost", "127.0.0.1"].includes(location.hostname);
    let id: string;
    try {
      id = api.render(element.current, {
        sitekey: local
          ? "1x00000000000000000000AA"
          : "0x4AAAAAAHNkUzY1IF3sutr3",
        action,
        size: "flexible",
        appearance: "interaction-only",
        "before-interactive-callback": () => {
          if (live) {
            clear();
            setFailed(false);
            setInteractive(true);
          }
        },
        "after-interactive-callback": () => {
          if (live) setInteractive(false);
        },
        theme: "auto",
        "response-field": false,
        callback: (token: string) => {
          if (live) {
            setFailed(false);
            setInteractive(false);
            update(action, token);
          }
        },
        "expired-callback": clear,
        "timeout-callback": clear,
        "error-callback": fail,
        "refresh-expired": "auto",
        "refresh-timeout": "auto",
      });
      widgetIdRef.current = id;
    } catch {
      queueMicrotask(fail);
      return;
    }
    return () => {
      live = false;
      widgetIdRef.current = null;
      api.remove(id);
    };
  }, [ready, action, update, widgetIdRef]);
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
      />
      <div className="hb-verification" data-visible={interactive || failed}>
        <div ref={element} className="hb-verification-host" />
        {failed && (
          <button
            type="button"
            className="relative text-sm text-mint hover:underline"
            onClick={() => {
              const id = widgetIdRef.current;
              if (id === null || !window.turnstile) {
                window.location.reload();
                return;
              }
              setFailed(false);
              window.turnstile.reset(id);
            }}
          >
            Retry security check
          </button>
        )}
      </div>
    </>
  );
}

export function useTurnstile(action: Action) {
  const widgetIdRef = useRef<string | null>(null);
  const [proof, setProof] = useState<{ action: Action; token: string }>();
  const update = useCallback(
    (action: Action, token: string) => setProof({ action, token }),
    [],
  );
  const token = proof?.action === action ? proof.token : "";
  function reset() {
    setProof(undefined);
    if (widgetIdRef.current !== null)
      window.turnstile?.reset(widgetIdRef.current);
  }
  return {
    token,
    reset,
    notifyFailure: () => verificationToast(action),
    widget: (
      <Challenge
        key={action}
        action={action}
        update={update}
        widgetIdRef={widgetIdRef}
      />
    ),
  };
}
