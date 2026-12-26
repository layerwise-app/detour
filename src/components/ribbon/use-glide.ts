import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const still = () => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Numbers that glide to their targets. Everything on the strip reads from 1
 * set, so the road, the labels, and the clocks always move together.
 */
export function useGlide(target: Record<string, number>, pinned: Record<string, number> = {}): Record<string, number> {
  const [shown, setShown] = useState(target);
  const state = useRef({ now: target, target, pinned, frame: 0, last: 0 });

  useIsoLayout(() => {
    const s = state.current;
    s.target = target;
    s.pinned = pinned;
    if (still()) {
      s.now = { ...target, ...pinned };
      setShown(s.now);
      return;
    }
    const step = (time: number) => {
      const dt = Math.min(40, time - (s.last || time - 16));
      s.last = time;
      const k = 1 - Math.exp(-dt / 75);
      let moving = false;
      const next: Record<string, number> = {};
      for (const [key, goal] of Object.entries(s.target)) {
        const held = s.pinned[key];
        const from = s.now[key] ?? goal;
        const to = held ?? goal;
        const gap = to - from;
        // Whatever is under the finger follows it exactly.
        if (held !== undefined || Math.abs(gap) < 0.15) next[key] = to;
        else {
          next[key] = from + gap * k;
          moving = true;
        }
        if (Math.abs(next[key]! - from) > 0.01) moving = true;
      }
      s.now = next;
      setShown(next);
      if (moving) s.frame = requestAnimationFrame(step);
      else {
        s.frame = 0;
        s.last = 0;
      }
    };
    if (!s.frame) s.frame = requestAnimationFrame(step);
  });

  useEffect(() => () => {
    cancelAnimationFrame(state.current.frame);
    state.current.frame = 0;
  }, []);
  return shown;
}
