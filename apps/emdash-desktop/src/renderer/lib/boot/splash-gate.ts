/**
 * The boot splash gate: decides when the single boot loading state ends.
 *
 * The splash stays up until the app's session/onboarding queries settle
 * (protected by the 60 s main-process boot watchdog), then races view
 * restoration — mementos, navigation, and the active Project desktop context —
 * against a short timer. Host readiness and attachment continue independently
 * behind the gate.
 */

export type SplashGateOutcome = 'ready' | 'timeout';

export const SPLASH_GATE_TIMEOUT_MS = 3000;

/**
 * Races the gate conditions against the splash deadline. A rejected condition
 * counts as settled: an errored dependency must surface its product error
 * state behind a lifted splash, never hold the splash forever.
 */
export function raceSplashGate(
  conditions: readonly Promise<unknown>[],
  timeoutMs: number
): Promise<SplashGateOutcome> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('timeout'), timeoutMs);
    void Promise.allSettled(conditions).then(() => {
      clearTimeout(timer);
      resolve('ready');
    });
  });
}

/**
 * Holds the splash until `appReady` settles so a slow backend never lifts the
 * splash into an empty shell, then bounds remaining view hydration with
 * `timeoutMs`.
 */
export async function waitForSplashGate(options: {
  appReady: Promise<unknown>;
  viewConditions: readonly Promise<unknown>[];
  timeoutMs: number;
}): Promise<SplashGateOutcome> {
  await options.appReady.catch(() => {});
  return raceSplashGate(options.viewConditions, options.timeoutMs);
}

export async function waitForActiveProjectContext(options: {
  navigationRestored: Promise<unknown>;
  projectsLoaded: Promise<unknown>;
  activeProjectId: () => string | undefined;
  hydrateProjectContext: (projectId: string) => Promise<unknown>;
}): Promise<void> {
  await options.navigationRestored;
  const projectId = options.activeProjectId();
  if (!projectId) return;
  await options.projectsLoaded;
  await options.hydrateProjectContext(projectId);
}

let resolveAppQueries: (() => void) | undefined;
const appQueries = new Promise<void>((resolve) => {
  resolveAppQueries = resolve;
});

/** AppContent reports that the session/onboarding queries have resolved. */
export function reportAppQueriesSettled(): void {
  resolveAppQueries?.();
}

/** Gate condition: the session/onboarding queries have resolved. */
export function appQueriesSettled(): Promise<void> {
  return appQueries;
}
