/**
 * PrimeReact overlay panels (Dropdown, MultiSelect, AutoComplete, Calendar…)
 * are appended to <body>, i.e. outside any open Radix Dialog / FormDrawer.
 * A modal dialog then gets in their way three ways:
 *
 *  1. Scroll lock (react-remove-scroll) cancels wheel/touch scrolling outside
 *     the dialog → the option list only scrolled by dragging its scrollbar.
 *  2. Focus trap (Radix FocusScope, document focusin/focusout listeners)
 *     pulls focus back into the dialog → a panel's search box can't be typed in.
 *  3. Outside-pointer block (`pointer-events: none` on <body>) and
 *     dismiss-on-outside-click → checkboxes can't be ticked / the sheet closes.
 *
 * (1) and (2) are handled here by stopping those events before they reach the
 * dialog's document-level listeners; the panel's own (React) handlers still
 * run. (3) is handled by CSS in index.css (pointer-events on the panels) and
 * by FormDrawer ignoring "outside" interactions that land in a panel.
 */
export const OVERLAY_PANEL_SELECTOR = [
  ".p-dropdown-panel",
  ".p-multiselect-panel",
  ".p-autocomplete-panel",
  ".p-datepicker",
  ".p-treeselect-panel",
  ".p-cascadeselect-panel",
].join(",");

/** True when `node` is inside a PrimeReact overlay panel. */
export function isInOverlayPanel(node: EventTarget | null | undefined): boolean {
  return node instanceof Element && node.closest(OVERLAY_PANEL_SELECTOR) !== null;
}

function keepInsidePanel(event: Event) {
  if (isInOverlayPanel(event.target)) event.stopPropagation();
}

// Focus moving into / out of a panel must not reach the dialog's focus trap.
function hideFocusMoveFromTrap(event: FocusEvent) {
  if (isInOverlayPanel(event.target) || isInOverlayPanel(event.relatedTarget)) {
    event.stopPropagation();
  }
}

let installed = false;

export function installOverlayScrollFix() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("wheel", keepInsidePanel, { capture: true, passive: true });
  window.addEventListener("touchmove", keepInsidePanel, { capture: true, passive: true });
  // Bubble phase on <body>: React's own listeners (on <body> for portals,
  // on #root otherwise) have already run; only the document-level focus
  // trap above <body> is kept from seeing the move.
  document.body.addEventListener("focusin", hideFocusMoveFromTrap);
  document.body.addEventListener("focusout", hideFocusMoveFromTrap);
}
