import { advance, planDay, travel, type Context, type Timed } from './schedule';
import { toUtc } from './time';
import type { Day, Stop } from './types';

/**
 * "Put this day in order": the shortest sensible order, by rules.
 * Fixed times are kept, booked rides stay attached to the station they leave
 * from, meals stay in meal hours, and a day that starts or ends at a bed or a
 * station keeps that end where it is.
 */
type Block = Stop[];
const EXACT_UP_TO = 8;

function stepCost(t: Timed): number {
  const p = t.problem;
  return (
    (t.leg && !t.leg.transport ? t.leg.minutes : 0) +
    (t.wait + (t.leg?.wait ?? 0)) * 0.35 +
    (p ? 400 + p.by * 12 : 0) +
    (t.mealOff ? 500 : 0)
  );
}

function run(block: Block, prev: Timed | null, day: Day, ctx: Context) {
  let cost = 0;
  let last = prev;
  for (const stop of block) {
    last = advance(last, stop, day, ctx);
    cost += stepCost(last);
  }
  return { cost, last: last! };
}

function total(order: Block[], day: Day, ctx: Context): number {
  const plan = planDay(day, order.flat(), ctx);
  const over = plan.problems.find((p) => p.kind === 'over')?.by ?? 0;
  return plan.items.reduce((n, i) => n + stepCost(i), 0) + over * 3;
}

export function orderDay(day: Day, stops: readonly Stop[], ctx: Context): Stop[] {
  if (stops.length < 3) {
    if (stops.length === 2) {
      const flipped = [stops[1]!, stops[0]!];
      const free = !stops[1]!.transportId && !isAnchor(stops[0]!) && !isAnchor(stops[1]!);
      if (free && total([flipped], day, ctx) < total([[...stops]], day, ctx) - 0.01) return flipped;
    }
    return [...stops];
  }

  const blocks: Block[] = [];
  for (const stop of stops) {
    if (stop.transportId && blocks.length) blocks.at(-1)!.push(stop);
    else blocks.push([stop]);
  }
  const head = isAnchor(blocks[0]![0]!) ? [blocks.shift()!] : [];
  const tail = blocks.length > 1 && isAnchor(blocks.at(-1)!.at(-1)!) ? [blocks.pop()!] : [];

  let best = [...head, ...blocks, ...tail];
  // Small gains are not worth reshuffling what people arranged.
  let bestCost = total(best, day, ctx) - 0.5;
  const consider = (order: Block[]) => {
    const cost = total(order, day, ctx);
    if (cost < bestCost) {
      bestCost = cost;
      best = order;
      return true;
    }
    return false;
  };

  if (blocks.length <= EXACT_UP_TO) {
    const first = head.length ? run(head[0]!, null, day, ctx) : { cost: 0, last: null };
    const least = floorOf(stops, day, ctx);
    const walk = (done: Block[], left: Block[], last: Timed | null, cost: number) => {
      if (cost + least(last, [...left, ...tail].flat()) >= bestCost) return;
      if (!left.length) {
        consider([...head, ...done, ...tail]);
        return;
      }
      const next = left
        .map((block) => ({ block, ...run(block, last, day, ctx) }))
        .sort((a, b) => a.cost - b.cost);
      for (const n of next) walk([...done, n.block], left.filter((b) => b !== n.block), n.last, cost + n.cost);
    };
    walk([], blocks, first.last, first.cost);
  } else {
    // Long days: keep moving single blocks and flipping runs while it helps.
    let improved = true;
    for (let round = 0; improved && round < 30; round++) {
      improved = false;
      const lo = head.length;
      const hi = best.length - tail.length;
      for (let i = lo; i < hi; i++)
        for (let j = lo; j < hi; j++) {
          if (i === j) continue;
          const moved = [...best];
          moved.splice(j, 0, ...moved.splice(i, 1));
          if (consider(moved)) improved = true;
          if (j > i) {
            const flipped = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
            if (consider(flipped)) improved = true;
          }
        }
    }
  }
  return best.flat();
}

/**
 * The least that the stops still to come can cost: each one is reached over
 * its shortest way, and what then runs past bedtime counts too. Orders that
 * can't beat the best one are left early, so the search keeps up with a finger.
 */
function floorOf(stops: readonly Stop[], day: Day, ctx: Context) {
  const nearest = new Map(
    stops.map((to) => [
      to.id,
      to.transportId ? 0 : Math.min(...stops.filter((s) => s.id !== to.id).map((from) => travel(from, to, ctx).minutes))
    ])
  );
  // A booked night train may move bedtime, so days with bookings skip that part.
  const bedtime = stops.some((s) => s.transportId)
    ? Infinity
    : Math.max(...stops.map((s) => toUtc(day.date, day.endMin, s.tz)));
  return (last: Timed | null, left: readonly Stop[]) => {
    if (!last) return 0;
    let legs = 0;
    let visits = 0;
    for (const s of left) {
      legs += nearest.get(s.id)!;
      visits += s.minutes;
    }
    // 1 minute of slack, because the day's end is rounded.
    return legs + Math.max(0, (last.endAt - bedtime) / 60000 + legs + visits - 1) * 3;
  };
}

function isAnchor(stop: Stop): boolean {
  return stop.kind === 'stay' || (stop.kind === 'station' && stop.fixedAt === null);
}
