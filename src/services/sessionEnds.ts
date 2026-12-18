import DeviceInfo from 'react-native-device-info';
import { z } from 'zod';
import { getMMKV } from '../stores';
import { logger } from '../utils/logger';
import { uuid } from '../utils/uuid';
import type { AppSessionEndReason, SessionEndReport } from './api/contracts';
import { userApi } from './api/endpoints';
import { runningOtaUpdateId } from './otaUpdates';
import { lastTokenReadProblem } from './tokenReadProblem';

/**
 * Sign-outs only this phone can see (D-146).
 *
 * The server records every sign-out it causes — a refused refresh, the
 * button, a password changed elsewhere — at the moment the phone is turned
 * away. What it cannot see is the phone losing its own saved sign-in: the
 * Keychain or Keystore failing to read it, the entry gone, or the member
 * pressing Sign out with no connection. Those are kept here, on disk, and
 * sent once somebody is signed in again (`sendSessionEndReports`); the server
 * keeps a report only when it is about the account sending it.
 *
 * MMKV rather than the Keychain on purpose: the point is to outlive the
 * Keychain failing. Nothing here is a secret — an account id, a reason, a
 * storage error.
 */

const OWNER_KEY = 'vokve.session.owner';
const REPORTS_KEY = 'vokve.session.endReports';
/** A phone failing on every launch says so ten times, not a thousand. */
const MAX_REPORTS = 10;

const reportSchema: z.ZodType<SessionEndReport> = z.object({
  id: z.string(),
  userId: z.string(),
  reason: z.enum(['keychain_error', 'tokens_missing', 'tokens_unreadable', 'signed_out_offline']),
  at: z.string(),
  detail: z.string().nullable(),
  appVersion: z.string().nullable(),
  otaUpdate: z.string().nullable(),
});

const storage = () => getMMKV();

/** Who this phone believes is signed in: set with every confirmed or restored member. */
export function markSignedIn(userId: string): void {
  try {
    if (storage().getString(OWNER_KEY) !== userId) {
      storage().set(OWNER_KEY, userId);
    }
  } catch (error) {
    logger.warn('sessionEnds', 'Could not remember who is signed in', error);
  }
}

/** Cleared first thing when a session ends, so an ending is never mistaken for a loss. */
export function clearSignedInMark(): void {
  try {
    storage().remove(OWNER_KEY);
  } catch {
    // Nothing to do: the worst case is one report too many.
  }
}

export function signedInOwner(): string | null {
  try {
    return storage().getString(OWNER_KEY) ?? null;
  } catch {
    return null;
  }
}

function readReports(): SessionEndReport[] {
  try {
    const raw = storage().getString(REPORTS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = z.array(reportSchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function writeReports(reports: SessionEndReport[]): void {
  try {
    if (reports.length === 0) {
      storage().remove(REPORTS_KEY);
    } else {
      storage().set(REPORTS_KEY, JSON.stringify(reports.slice(-MAX_REPORTS)));
    }
  } catch (error) {
    logger.warn('sessionEnds', 'Could not keep the sign-out report', error);
  }
}

/** Keeps one report, to be sent once somebody is signed in. */
export function noteAppSessionEnd(
  userId: string,
  reason: AppSessionEndReason,
  detail: string | null = null,
): void {
  logger.warn('sessionEnds', `Session lost on this phone: ${reason}`, detail);
  writeReports([
    ...readReports(),
    {
      id: uuid(),
      userId,
      reason,
      at: new Date().toISOString(),
      detail,
      appVersion: safeVersion(),
      otaUpdate: runningOtaUpdateId ?? null,
    },
  ]);
}

/**
 * A launch or a refresh that found no saved sign-in, on a phone that
 * believed somebody was signed in. Says which of the three it was — the
 * storage failing, the entry unreadable, or simply gone — and returns
 * whether anything was noted.
 *
 * A storage failure keeps the mark: the tokens may still be there, and if
 * the next launch fails the same way that is worth a report of its own.
 */
export function noteLostSession(): boolean {
  const owner = signedInOwner();
  if (!owner) {
    return false;
  }
  const problem = lastTokenReadProblem();
  if (problem?.reason === 'keychain_error') {
    noteAppSessionEnd(owner, 'keychain_error', problem.detail);
    return true;
  }
  noteAppSessionEnd(
    owner,
    problem?.reason === 'tokens_unreadable' ? 'tokens_unreadable' : 'tokens_missing',
    problem?.detail ?? null,
  );
  clearSignedInMark();
  return true;
}

let sending: Promise<void> | null = null;

/**
 * Sends what is waiting. Fire-and-forget from every session start; a report
 * that does not get through stays for the next one. The server answers which
 * it kept, and a report about another account is dropped by it — so whatever
 * reached it is gone from here either way.
 */
export function sendSessionEndReports(): Promise<void> {
  sending =
    sending ??
    (async () => {
      const reports = readReports();
      if (reports.length === 0) {
        return;
      }
      try {
        await userApi.reportSessionEnds(reports);
        const sent = new Set(reports.map(report => report.id));
        writeReports(readReports().filter(report => !sent.has(report.id)));
      } catch (error) {
        logger.warn('sessionEnds', 'Sign-out reports not sent yet', error);
      }
    })().finally(() => {
      sending = null;
    });
  return sending;
}

function safeVersion(): string | null {
  try {
    return DeviceInfo.getVersion();
  } catch {
    return null;
  }
}
