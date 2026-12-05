/**
 * PrimeReact overlay panels (Dropdown, MultiSelect, AutoComplete, Calendar)
 * are appended to <body>. When one opens from inside a Radix Dialog or
 * FormDrawer, the dialog's scroll lock (react-remove-scroll, a document-level
 * wheel/touchmove listener) cancels any scrolling outside the dialog, so the
 * option list only scrolled by dragging its scrollbar.
 *
 * Catching those events at window (capture phase, the very first stop) and
 * stopping them there keeps them from reaching that lock; the browser's own
 * scrolling of the panel is untouched.
 */
const PANEL_SELECTOR = [
  ".p-dropdown-panel",
  ".p-multiselect-panel",
  ".p-autocomplete-panel",
  ".p-datepicker",
  ".p-treeselect-panel",
  ".p-cascadeselect-panel",
].join(",");

function keepInsidePanel(event: Event) {
  const target = event.target;
  if (target instanceof Element && target.closest(PANEL_SELECTOR)) {
    event.stopPropagation();
  }
}

let installed = false;

export function installOverlayScrollFix() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("wheel", keepInsidePanel, { capture: true, passive: true });
  window.addEventListener("touchmove", keepInsidePanel, { capture: true, passive: true });
}
