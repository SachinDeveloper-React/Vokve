import React, { memo } from 'react';
import { BadgeCheck } from 'lucide-react-native';
import { useTheme } from '../../theme';
import type { Review } from '../../types/models';
import { formatRelativeDay } from '../../utils/format';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Pressable } from '../form/Pressable';
import { RatingStars } from './RatingStars';
import { ReviewPhotoStrip } from './ReviewPhotoStrip';

interface Props {
  review: Review;
  /** The product's name, for the photos opened full screen. */
  itemTitle?: string;
  /** Offered on the reader's own review. */
  onEdit?: (review: Review) => void;
  /** Offered on everybody else's (D-140). */
  onReport?: (review: Review) => void;
  /** Blocking its writer, offered on everybody else's (D-144). */
  onBlock?: (review: Review) => void;
}

/**
 * One review: stars, the title if there is one, the words, its photos
 * (D-130) to open full screen, and who — a
 * first name, a "Verified buyer" tick where the shop sold it to them.
 * The reader's own carries an Edit instead of a byline, since they know
 * who wrote it; anybody else's carries a Report (D-140) and a Block (D-144).
 */
export const ReviewCard = memo(
  ({ review, itemTitle, onEdit, onReport, onBlock }: Props) => {
  const { colors } = useTheme();
  // The writer sees their own photos still being checked, marked so; a
  // photo turned down is not drawn at all (D-130).
  const photos = (review.photos ?? [])
    .filter(photo => photo.status !== 'rejected')
    .map(photo => ({
      url: photo.url,
      label: photo.status === 'pending' ? 'Being checked' : null,
    }));
  return (
    <Card radius="xl" padding="base">
      <VStack gap="sm">
        <HStack align="center" justify="between" gap="sm">
          <RatingStars value={review.rating} size="sm" />
          <AppText variant="micro" color="textTertiary">
            {formatRelativeDay(review.createdAt)}
          </AppText>
        </HStack>
        {review.title ? (
          <AppText variant="bodyStrong">{review.title}</AppText>
        ) : null}
        <AppText variant="body" color="textSecondary">
          {review.body}
        </AppText>
        <ReviewPhotoStrip
          photos={photos}
          title={itemTitle ?? review.title ?? 'Review photos'}
        />
        <HStack align="center" justify="between" gap="sm">
          <HStack align="center" gap="xs">
            <AppText variant="micro" color="textSecondary">
              {review.mine ? 'You' : review.authorName}
            </AppText>
            {review.verified ? (
              <HStack align="center" gap="xxs">
                <Icon as={BadgeCheck} size="xs" tint={colors.success} />
                <AppText variant="micro" style={{ color: colors.success }}>
                  Verified buyer
                </AppText>
              </HStack>
            ) : null}
          </HStack>
          {review.mine && onEdit ? (
            <Pressable
              onPress={() => onEdit(review)}
              feedback="opacity"
              accessibilityRole="button"
              accessibilityLabel="Edit your review"
            >
              <AppText variant="micro" color="primary">
                Edit
              </AppText>
            </Pressable>
          ) : null}
          {!review.mine && (onReport || onBlock) ? (
            <HStack align="center" gap="md">
              {onReport ? (
                <Pressable
                  onPress={() => onReport(review)}
                  feedback="opacity"
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Report ${review.authorName}'s review`}
                >
                  <AppText variant="micro" color="textTertiary">
                    Report
                  </AppText>
                </Pressable>
              ) : null}
              {onBlock ? (
                <Pressable
                  onPress={() => onBlock(review)}
                  feedback="opacity"
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Block ${review.authorName}`}
                >
                  <AppText variant="micro" color="textTertiary">
                    Block
                  </AppText>
                </Pressable>
              ) : null}
            </HStack>
          ) : null}
        </HStack>
      </VStack>
    </Card>
  );
  },
);

ReviewCard.displayName = 'ReviewCard';
