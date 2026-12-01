import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { raceSplashGate, waitForActiveProjectContext, waitForSplashGate } from './splash-gate';

describe('raceSplashGate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves ready when every condition settles before the deadline', async () => {
    let resolveSlow: () => void = () => {};
    const slow = new Promise<void>((resolve) => {
      resolveSlow = resolve;
    });

    const outcome = raceSplashGate([Promise.resolve(), slow], 3000);

    await vi.advanceTimersByTimeAsync(1000);
    resolveSlow();
    await expect(outcome).resolves.toBe('ready');
  });

  it('resolves timeout when a condition is still pending at the deadline', async () => {
    const never = new Promise<void>(() => {});

    const outcome = raceSplashGate([Promise.resolve(), never], 3000);

    await vi.advanceTimersByTimeAsync(3000);
    await expect(outcome).resolves.toBe('timeout');
  });

  it('counts a rejected condition as settled instead of holding the splash', async () => {
    const failed = Promise.reject(new Error('backend never came up'));

    const outcome = raceSplashGate([failed, Promise.resolve()], 3000);

    await vi.advanceTimersByTimeAsync(0);
    await expect(outcome).resolves.toBe('ready');
  });

  it('resolves ready immediately with no conditions', async () => {
    const outcome = raceSplashGate([], 3000);

    await vi.advanceTimersByTimeAsync(0);
    await expect(outcome).resolves.toBe('ready');
  });

  it('keeps the timeout outcome when conditions settle after the deadline', async () => {
    let resolveLate: () => void = () => {};
    const late = new Promise<void>((resolve) => {
      resolveLate = resolve;
    });

    const outcome = raceSplashGate([late], 3000);

    await vi.advanceTimersByTimeAsync(3000);
    resolveLate();
    await vi.advanceTimersByTimeAsync(0);
    await expect(outcome).resolves.toBe('timeout');
  });
});

describe('waitForActiveProjectContext', () => {
  it('settles after desktop context hydration without waiting for Host attachment', async () => {
    const hydrateProjectContext = vi.fn().mockResolvedValue(undefined);

    await expect(
      waitForActiveProjectContext({
        navigationRestored: Promise.resolve(),
        projectsLoaded: Promise.resolve(),
        activeProjectId: () => 'project-id',
        hydrateProjectContext,
      })
    ).resolves.toBeUndefined();

    expect(hydrateProjectContext).toHaveBeenCalledWith('project-id');
  });
});

describe('waitForSplashGate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds the splash past the view timeout while appReady is pending, then resolves ready', async () => {
    let resolveAppReady: () => void = () => {};
    const appReady = new Promise<void>((resolve) => {
      resolveAppReady = resolve;
    });
    let settled = false;
    const outcome = waitForSplashGate({
      appReady,
      viewConditions: [Promise.resolve()],
      timeoutMs: 3000,
    }).then((result) => {
      settled = true;
      return result;
    });

    await vi.advanceTimersByTimeAsync(20_000);
    expect(settled).toBe(false);

    resolveAppReady();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
    await expect(outcome).resolves.toBe('ready');
  });

  it('bounds viewConditions with timeoutMs after appReady resolves', async () => {
    let resolveAppReady: () => void = () => {};
    const appReady = new Promise<void>((resolve) => {
      resolveAppReady = resolve;
    });
    const never = new Promise<void>(() => {});

    const outcome = waitForSplashGate({
      appReady,
      viewConditions: [never],
      timeoutMs: 3000,
    });

    await vi.advanceTimersByTimeAsync(10_000);
    resolveAppReady();
    await vi.advanceTimersByTimeAsync(2999);
    await vi.advanceTimersByTimeAsync(1);
    await expect(outcome).resolves.toBe('timeout');
  });

  it('treats a rejected appReady as settled so the splash can lift', async () => {
    const failed = Promise.reject(new Error('query failed'));

    const outcome = waitForSplashGate({
      appReady: failed,
      viewConditions: [Promise.resolve()],
      timeoutMs: 3000,
    });

    await vi.advanceTimersByTimeAsync(0);
    await expect(outcome).resolves.toBe('ready');
  });
});
