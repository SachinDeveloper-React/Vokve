import React, { memo, useCallback, useMemo } from 'react';
import { ActionSheet } from '../disclosure/ActionSheet';
import { useToast } from '../feedback/Toast';
import type { ReviewReportInput } from '../../services/api/contracts';
import { shopApi } from '../../services/api/endpoints';
import { toApiError } from '../../services/api/errors';
import type { Review } from '../../types/models';

const REASONS: readonly {
  value: ReviewReportInput['reason'];
  label: string;
}[] = [
  { value: 'offensive', label: 'Rude or offensive' },
  { value: 'spam', label: 'Spam or fake' },
  { value: 'personal_info', label: 'Shares personal details' },
  { value: 'not_about_product', label: 'Not about this product' },
  { value: 'other', label: 'Something else' },
];

interface Props {
  itemId: string;
  /** The review being reported; null keeps the sheet closed. */
  review: Review | null;
  onClose: () => void;
  /** It went through: the caller takes the review off its list. */
  onReported: (reviewId: string) => void;
}

/**
 * Reporting somebody else's review (D-140): pick why, and it is sent. The
 * reader never sees that review again, whatever the team decides, so the
 * list drops it at once instead of waiting for the next read.
 */
export const ReportReviewSheet = memo(
  ({ itemId, review, onClose, onReported }: Props) => {
    const toast = useToast();

    const send = useCallback(
      async (target: Review, reason: ReviewReportInput['reason']) => {
        try {
          await shopApi.reportReview(itemId, target.id, { reason });
          onReported(target.id);
          toast.show({
            title: 'Thanks for telling us',
            message:
              "You won't see this review again. Our team will look at it.",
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
      [itemId, onReported, toast],
    );

    const actions = useMemo(
      () =>
        review
          ? REASONS.map(reason => ({
              label: reason.label,
              onPress: () => {
                send(review, reason.value);
              },
            }))
          : [],
      [review, send],
    );

    return (
      <ActionSheet
        visible={review !== null}
        onClose={onClose}
        title="Report this review"
        message="What's wrong with it? The team reads every report."
        actions={actions}
      />
    );
  },
);

ReportReviewSheet.displayName = 'ReportReviewSheet';
