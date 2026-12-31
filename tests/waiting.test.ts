import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { PATIENCE, Scout } from '../src/view/rehearsal';

/** A scout who has seen all of these programs. */
function scout(programs: object[]): Scout {
  const renderer = { extensions: { has: () => true }, info: { programs }, getContext: () => ({ flush: () => {} }) } as unknown as THREE.WebGLRenderer;
  const s = new Scout(renderer, null as never, null as never);
  for (const p of programs as { cacheKey: string }[]) (s as unknown as { shown: Set<unknown> }).shown.add(p.cacheKey);
  return s;
}
const program = (cacheKey: string, ready: () => boolean) => ({ cacheKey, program: {}, isReady: ready, getUniforms: () => {} });

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

it('waits for the slowest program', async () => {
  const from = performance.now(), over = vi.fn();
  void scout([program('a', () => true), program('b', () => performance.now() - from > 5000)]).ready().then(over);
  await vi.advanceTimersByTimeAsync(4900);
  expect(over).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(over).toHaveBeenCalled();
});
it('does not wait for one that was thrown away', async () => {
  const lost: { program?: object } = program('a', () => false), over = vi.fn();
  void scout([lost]).ready().then(over);
  await vi.advanceTimersByTimeAsync(100);
  lost.program = undefined;
  await vi.advanceTimersByTimeAsync(100);
  expect(over).toHaveBeenCalled();
});
it('does not wait for ever', async () => {
  const over = vi.fn();
  void scout([program('a', () => false)]).ready().then(over);
  await vi.advanceTimersByTimeAsync(PATIENCE + 100);
  expect(over).toHaveBeenCalled();
});
