"use client";

import { useState, type ReactNode } from "react";
import { Card, cx } from "./index";

export function FoldableCard({
  title,
  badge,
  summary,
  actions,
  defaultOpen = false,
  className,
  children,
}: {
  title: ReactNode;
  badge?: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Card className={className}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <h2 className="truncate text-[16px] font-bold tracking-tight text-ink">{title}</h2>
          {badge && <span className="shrink-0">{badge}</span>}
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          {actions}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={cx(
              "inline-flex min-h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-bold transition",
              open ? "bg-surface-2 text-ink-soft" : "bg-surface-2 text-ink hover:brightness-95",
            )}
          >
            {open ? "접기 ▴" : "자세히 ▾"}
          </button>
        </div>
      </div>

      {!open && summary && <div className="mt-2 text-xs text-ink-soft">{summary}</div>}
      {open && <div className="mt-3 border-t border-line pt-3">{children}</div>}
    </Card>
  );
}
