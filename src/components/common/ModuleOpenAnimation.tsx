/**
 * Plays the module-switch "diamond open" (see lib/screenSwitch.ts).
 * Submodule changes inside the same module don't animate.
 *
 * Menu clicks already froze the old screen on top (holdScreen); this
 * component opens that copy once the new page is in. For switches that didn't
 * come from a menu click (back button, links) it copies the old screen itself
 * in getSnapshotBeforeUpdate — the one moment the old DOM is still there,
 * which is why this is a class component.
 */
import { Component, type RefObject } from "react";

import {
  coverNow,
  isHolding,
  playCover,
  registerPage,
  takeHeld,
  type Cover,
} from "@/lib/screenSwitch";

type Props = {
  /** The page area (breadcrumb + page). */
  targetRef: RefObject<HTMLElement | null>;
  /** Current module; a change plays the diamond open. */
  moduleId: string | undefined;
  /** Current URL path; with a copy held from a click, any change plays it. */
  pathname: string;
};

/** Did the module change between two renders? */
const moduleChanged = (prev: Props, next: Props) =>
  !!prev.moduleId && !!next.moduleId && prev.moduleId !== next.moduleId;

export class ModuleOpenAnimation extends Component<Props> {
  private stop: (() => void) | null = null;
  private unregister: (() => void) | null = null;

  componentDidMount() {
    this.unregister = registerPage(() => this.props.targetRef.current);
  }

  getSnapshotBeforeUpdate(prev: Props): Cover | "held" | null {
    const el = this.props.targetRef.current;
    if (!el) return null;
    const changed = moduleChanged(prev, this.props);
    // A menu click already froze the old screen: play it on the page change.
    if (isHolding() && (changed || prev.pathname !== this.props.pathname)) return "held";
    return changed ? coverNow(el) : null;
  }

  componentDidUpdate(_prev: Props, _state: unknown, snap: Cover | "held" | null) {
    const el = this.props.targetRef.current;
    const cover = snap === "held" ? takeHeld() : snap;
    if (!cover) return;
    if (!el) {
      cover.ghost.remove();
      return;
    }
    this.stop?.();
    this.stop = playCover(el, cover);
  }

  componentWillUnmount() {
    this.stop?.();
    this.unregister?.();
  }

  render() {
    return null;
  }
}
