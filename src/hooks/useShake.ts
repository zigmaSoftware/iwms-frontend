import { useCallback } from "react";
import { useAnimate, useReducedMotion } from "framer-motion";

/** `const [ref, shake] = useShake()` — call shake() to wobble ref's element (invalid input feedback). */
export function useShake<T extends Element = HTMLDivElement>() {
  const [scope, animate] = useAnimate<T>();
  const reduce = useReducedMotion();
  const shake = useCallback(() => {
    if (reduce || !scope.current) return;
    void animate(scope.current, { x: [0, -7, 7, -7, 7, -4, 4, 0] }, { duration: 0.4 });
  }, [animate, reduce, scope]);
  return [scope, shake] as const;
}
