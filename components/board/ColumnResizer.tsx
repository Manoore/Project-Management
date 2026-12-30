'use client';
import { useEffect, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

/** A width chosen by dragging, remembered in this browser under `key`; null until one is chosen. */
export function useSavedWidth(key: string) {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => { setWidth(Number(localStorage.getItem(key)) || null); }, [key]);
  const save = (w: number | null) => {
    setWidth(w);
    if (w) localStorage.setItem(key, String(w)); else localStorage.removeItem(key);
  };
  return [width, save] as const;
}

/** The width that shows the longest of these texts on one line, with `pad` pixels after it. */
function widthToFit(texts: Iterable<HTMLElement>, pad: number) {
  let w = 0;
  for (const el of texts) {
    const wrap = el.style.whiteSpace;
    el.style.whiteSpace = 'nowrap';
    const text = document.createRange();
    text.selectNodeContents(el);
    const cell = el.closest('.cell, td, .gantt-names')!;
    w = Math.max(w, el.getBoundingClientRect().left - cell.getBoundingClientRect().left + text.getBoundingClientRect().width + pad);
    el.style.whiteSpace = wrap;
  }
  return Math.ceil(w);
}

/**
 * The right edge of a column: drag to resize, double-click to show its text in full and again to go back.
 * The width lives in the CSS variable `name` on `box`, so a drag moves the page without re-rendering it.
 */
export function ColumnResizer({ label, name, box, texts, pad = 24, min = 80, max = 1200, width, save }: {
  label: string; name: string; box: RefObject<HTMLElement | null>;
  /** Selector for the column's texts, measured by the double-click. */
  texts: string; pad?: number; min?: number; max?: number;
  width: number | null; save: (w: number | null) => void;
}) {
  const [from, setFrom] = useState<{ x: number; w: number; was: string } | null>(null);
  const clamp = (n: number) => Math.round(Math.min(max, Math.max(min, n)));
  const at = (e: PointerEvent) => clamp(from!.w + e.clientX - from!.x);
  const show = (value: string) => box.current?.style.setProperty(name, value);
  const now = (el: HTMLElement) => el.parentElement!.offsetWidth;
  const toggle = () => {
    const fit = clamp(widthToFit(box.current?.querySelectorAll<HTMLElement>(texts) ?? [], pad));
    save(width && width >= fit ? null : fit);
  };
  const down = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setFrom({ x: e.clientX, w: now(e.currentTarget), was: box.current?.style.getPropertyValue(name) ?? '' });
  };
  const up = (e: PointerEvent) => {
    if (!from) return;
    if (Math.abs(e.clientX - from.x) > 2) { show(`${at(e)}px`); save(at(e)); }
    setFrom(null);
  };
  const key = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === 'Enter') toggle();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') save(clamp(now(e.currentTarget) + (e.key === 'ArrowRight' ? 20 : -20)));
    else return;
    e.preventDefault();
  };
  return (
    <span className={`col-resizer ${from ? 'on' : ''}`} role="separator" aria-orientation="vertical" aria-label={`Resize ${label}`} tabIndex={0}
      aria-valuenow={width ?? undefined} aria-valuemin={min} aria-valuemax={max} title="Drag to resize. Double-click to show the full text, and again to go back."
      // Without this the browser starts dragging the selected text, or the whole heading, instead.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={down} onPointerMove={(e) => { if (from) show(`${at(e)}px`); }} onPointerUp={up}
      onPointerCancel={() => { if (from) show(from.was); setFrom(null); }}
      onDoubleClick={toggle} onKeyDown={key} />
  );
}
