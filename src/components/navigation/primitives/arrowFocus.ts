import type { KeyboardEvent } from "react";

/** Move focus between sibling nodes with the arrow keys. */
export function arrowFocus(e: KeyboardEvent<HTMLElement>, selector = "[data-node]") {
  const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"];
  if (!keys.includes(e.key)) return;
  e.preventDefault();
  const root = e.currentTarget;
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(selector));
  const i = nodes.indexOf(document.activeElement as HTMLElement);
  const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
  nodes[(i + d + nodes.length) % nodes.length]?.focus();
}

