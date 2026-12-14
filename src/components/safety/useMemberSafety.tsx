import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Ban, Flag } from 'lucide-react-native';
import { ActionSheet, type SheetAction } from '../disclosure/ActionSheet';
import { useToast } from '../feedback/Toast';
import { accountApi } from '../../services/api/endpoints';
import { toApiError } from '../../services/api/errors';
import type { MemberReportReason } from '../../types/models';

/**
 * Somebody else's words or face on a screen (D-144): a review, a product
 * question, or a place on the leaderboard or in a challenge's standings.
 * `id` is what the server gave the app for that thing.
 */
export type SafetyTarget =
  | { kind: 'review'; id: string; name: string }
  | { kind: 'question'; id: string; name: string }
  | {
      kind: 'member';
      id: string;
      name: string;
      where: 'leaderboard' | 'challenge';
    };

type Step = 'menu' | 'report' | 'block';

const REASONS: Record<
  'question' | 'member',
  readonly { value: MemberReportReason; label: string }[]
> = {
  member: [
    { value: 'offensive', label: 'Rude or offensive name or photo' },
    { value: 'spam', label: 'Spam or a fake account' },
    { value: 'personal_info', label: 'Shares personal details' },
    { value: 'other', label: 'Something else' },
  ],
  question: [
    { value: 'offensive', label: 'Rude or offensive' },
    { value: 'spam', label: 'Spam or advertising' },
    { value: 'personal_info', label: 'Shares personal details' },
    { value: 'other', label: 'Something else' },
  ],
};

interface Options {
  /** It went through: the caller reads its list again without them. */
  onBlocked?: (target: SafetyTarget) => void;
}

export interface MemberSafety {
  /** "Report" and "Block" for a question or a place on a board. */
  open: (target: SafetyTarget) => void;
  /** Straight to "Block …?" — a review card carries its own Report. */
  block: (target: SafetyTarget) => void;
  /** The sheet; render it once on the screen. */
  element: React.ReactElement;
}

/**
 * Reporting and blocking another member, from wherever they are shown
 * (D-144, App Review guideline 1.2). One sheet walks through it: the
 * choice, then the reason or the confirmation.
 *
 * Blocking hides the member's reviews, photos and questions from the
 * reader and takes their name and photo off the boards; they are not told.
 * A report of a name, photo or question goes to the team as a support
 * ticket. A review's report has its own sheet (D-140).
 */
export function useMemberSafety({ onBlocked }: Options = {}): MemberSafety {
  const toast = useToast();
  const [stage, setStage] = useState<{
    step: Step;
    target: SafetyTarget;
  } | null>(null);
  // The latest callback, without re-making the sheet each render.
  const blockedRef = useRef(onBlocked);
  blockedRef.current = onBlocked;

  const close = useCallback(() => setStage(null), []);
  const open = useCallback(
    (target: SafetyTarget) => setStage({ step: 'menu', target }),
    [],
  );
  const block = useCallback(
    (target: SafetyTarget) => setStage({ step: 'block', target }),
    [],
  );

  const sendBlock = useCallback(
    async (target: SafetyTarget) => {
      try {
        await accountApi.block({ kind: target.kind, id: target.id });
        toast.show({
          title: `${target.name} is blocked`,
          message:
            'You can unblock them in Account › Privacy › Blocked members.',
          tone: 'success',
        });
        blockedRef.current?.(target);
      } catch (caught) {
        toast.show({
          title: "Couldn't block them",
          message: toApiError(caught).message,
          tone: 'warning',
        });
      }
    },
    [toast],
  );

  const sendReport = useCallback(
    async (
      target: Exclude<SafetyTarget, { kind: 'review' }>,
      reason: MemberReportReason,
    ) => {
      try {
        await accountApi.reportMember({
          kind: target.kind,
          id: target.id,
          reason,
          ...(target.kind === 'member' ? { where: target.where } : {}),
        });
        toast.show({
          title: 'Thanks for telling us',
          message:
            'Our team will look at it. Any reply comes under Help & Support.',
          tone: 'success',
        });
      } catch (caught) {
        toast.show({
          title: "Couldn't send the report",
          message: toApiError(caught).message,
          tone: 'warning',
        });
      }
    },
    [toast],
  );

  const sheet = useMemo((): {
    title?: string;
    message?: string;
    actions: SheetAction[];
  } => {
    if (!stage) return { actions: [] };
    const { step, target } = stage;
    const name = target.name;

    if (step === 'block') {
      return {
        title: `Block ${name}?`,
        message:
          target.kind === 'member'
            ? "You won't see their name or photo on the leaderboard or in challenges, or anything they write in the shop. They won't be told."
            : "You won't see their reviews, photos or questions any more, or their name and photo on the leaderboard. They won't be told.",
        actions: [
          {
            label: `Block ${name}`,
            icon: Ban,
            destructive: true,
            onPress: () => {
              sendBlock(target);
            },
          },
        ],
      };
    }

    if (step === 'report' && target.kind !== 'review') {
      return {
        title:
          target.kind === 'member'
            ? `Report ${name}`
            : 'Report this question',
        message: "What's wrong? The team reads every report.",
        actions: REASONS[target.kind].map(reason => ({
          label: reason.label,
          onPress: () => {
            sendReport(target, reason.value);
          },
        })),
      };
    }

    // The choice. Each next step keeps the sheet up: the action sheet
    // closes, then the step opens it again in the same render.
    return {
      title: name,
      actions: [
        ...(target.kind === 'review'
          ? []
          : [
              {
                label:
                  target.kind === 'member'
                    ? 'Report name or photo'
                    : 'Report this question',
                icon: Flag,
                onPress: () => setStage({ step: 'report', target }),
              },
            ]),
        {
          label: `Block ${name}`,
          icon: Ban,
          destructive: true,
          onPress: () => setStage({ step: 'block', target }),
        },
      ],
    };
  }, [sendBlock, sendReport, stage]);

  const element = (
    <ActionSheet
      visible={stage !== null}
      onClose={close}
      title={sheet.title}
      message={sheet.message}
      actions={sheet.actions}
    />
  );

  return { open, block, element };
}
