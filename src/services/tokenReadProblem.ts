/**
 * Why the last read of the saved sign-in came back empty, when it was not
 * simply "nothing saved" (D-146).
 *
 * Its own module with no imports, because the two places that need it sit at
 * opposite ends of a cycle: the secure storage writes it, and the API client
 * (which imports the secure storage) and the auth store read it.
 *
 * `keychain_error`: the Keychain / Android Keystore threw — locked before the
 * first unlock after a reboot, a Keystore that would not decrypt. The tokens
 * may well still be there, and the next read may work.
 * `tokens_unreadable`: something was saved, but not in a shape this build
 * reads; it was dropped.
 */
export interface TokenReadProblem {
  reason: 'keychain_error' | 'tokens_unreadable';
  detail: string;
  at: number;
}

let problem: TokenReadProblem | null = null;

export function noteTokenReadProblem(reason: TokenReadProblem['reason'], error: unknown): void {
  problem = { reason, detail: describe(error), at: Date.now() };
}

/** A read that answered (tokens or a clean "none") clears it. */
export function clearTokenReadProblem(): void {
  problem = null;
}

export function lastTokenReadProblem(): TokenReadProblem | null {
  return problem;
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`.slice(0, 300);
  }
  return String(error).slice(0, 300);
}
