import { CaretDown, Check } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";

/**
 * Authentic Magpie Settings 2-option segmented toggle ([ 关闭 | 开启 ] / [ Off | On ]).
 */
export function MagpieSwitch({
  checked,
  onChange,
  offLabel = "Off",
  onLabel = "On",
  ariaLabel,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  offLabel?: string;
  onLabel?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <div
      className="segmented sm onoff"
      role="group"
      aria-label={ariaLabel}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-pressed={!checked}
        disabled={disabled}
        className={!checked ? "active" : ""}
        onClick={() => {
          if (checked) onChange(false);
        }}
      >
        {offLabel}
      </button>
      <button
        type="button"
        aria-pressed={checked}
        disabled={disabled}
        className={checked ? "active" : ""}
        onClick={() => {
          if (!checked) onChange(true);
        }}
      >
        {onLabel}
      </button>
    </div>
  );
}

export interface MenuOption {
  value: string;
  label: string;
}

export function MagpieMenu({
  value,
  options,
  onChange,
  ariaLabel,
  minWidth = 108,
}: {
  value: string;
  options: ReadonlyArray<MenuOption>;
  onChange: (value: string) => void;
  ariaLabel?: string;
  minWidth?: number;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  const active = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (!rootRef.current?.contains(ev.target as Node)) setOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="app-menu" ref={rootRef} style={{ minWidth }}>
      <button
        ref={triggerRef}
        type="button"
        className="app-menu-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="truncate">{active?.label ?? ""}</span>
        <CaretDown size={11} className="app-menu-chevron" />
      </button>
      {open && (
        <div id={listId} className="app-menu-list" role="listbox">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={isSelected ? "active" : ""}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check size={12} style={{ color: "var(--accent)", flex: "none" }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
