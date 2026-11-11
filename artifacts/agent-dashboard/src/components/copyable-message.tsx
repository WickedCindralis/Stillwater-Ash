import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";

type CopyableMessageProps = {
  content: string;
  className: string;
  buttonTestId: string;
  children: ReactNode;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

async function writeFormattedClipboard(content: string): Promise<void> {
  const plainText = content;
  const htmlText = `<div style="white-space:pre-wrap;font-family:Georgia,serif">${escapeHtml(content)}</div>`;

  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([htmlText], { type: "text/html" }),
          "text/plain": new Blob([plainText], { type: "text/plain" }),
        }),
      ]);
      return;
    } catch {
      // Fall through to plain text, which still preserves the original line breaks.
    }
  }

  if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable");
  await navigator.clipboard.writeText(plainText);
}

export default function CopyableMessage({
  content,
  className,
  buttonTestId,
  children,
}: CopyableMessageProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const longPressCopied = useRef(false);

  useEffect(() => () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
  }, []);

  const copy = async () => {
    if (!content) return;
    try {
      await writeFormattedClipboard(content);
      setCopied(true);
      setCopyFailed(false);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopyFailed(true);
      setCopied(false);
    }
  };

  const clearHold = () => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  const startHold = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch" || !content) return;
    longPressCopied.current = false;
    clearHold();
    holdTimer.current = window.setTimeout(() => {
      longPressCopied.current = true;
      void copy();
    }, 600);
  };

  const feedback = copyFailed ? "Copy failed" : copied ? "Copied" : "Copy message as formatted text";

  return (
    <div
      className={`${className} relative`}
      onPointerDown={startHold}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      onPointerLeave={clearHold}
      onContextMenu={(event) => {
        event.preventDefault();
        if (!longPressCopied.current) void copy();
      }}
    >
      {children}
      {content && (
        <button
          type="button"
          onPointerDown={(event) => {
            event.stopPropagation();
            clearHold();
          }}
          onClick={(event) => {
            event.stopPropagation();
            void copy();
          }}
          className="absolute right-1.5 top-1.5 z-10 rounded-md p-1.5 text-white/45 hover:bg-black/20 hover:text-gold focus-visible:outline focus-visible:outline-1 focus-visible:outline-gold"
          title={feedback}
          aria-label={feedback}
          data-testid={buttonTestId}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className={`h-3.5 w-3.5 ${copyFailed ? "text-red-300" : ""}`} />}
        </button>
      )}
    </div>
  );
}
