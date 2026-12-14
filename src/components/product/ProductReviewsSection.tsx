import React, { memo, useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MessageSquarePlus } from 'lucide-react-native';
import { useReviews } from '../../hooks/useReviews';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import type { Review, ShopItem } from '../../types/models';
import { withAlpha } from '../../utils/color';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { RatingStars } from '../shop/RatingStars';
import { ReportReviewSheet } from '../shop/ReportReviewSheet';
import { useMemberSafety } from '../safety/useMemberSafety';
import { ReviewCard } from '../shop/ReviewCard';
import { ReviewPhotoStrip } from '../shop/ReviewPhotoStrip';
import { ShopSectionHeader } from '../shop/ShopSectionHeader';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface Props {
  item: ShopItem;
  /** The server's heading (RULES R21). */
  title: string;
  /** How many reviews are shown here before "See all" — the panel's figure. */
  shown: number;
}

const makeStyles = ({ colors, spacing, radius }: ThemeShape) =>
  StyleSheet.create({
    bars: { flex: 1, gap: spacing.xxs },
    track: {
      flex: 1,
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: withAlpha(colors.foreground, 0.08),
      overflow: 'hidden',
    },
    fill: {
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.gold,
    },
    starLabel: { width: 14, textAlign: 'right' },
    countLabel: { minWidth: 22, textAlign: 'right' },
    average: { minWidth: 92, alignItems: 'center' },
  });

/**
 * Ratings and reviews on the product page (RULES R15, R21): the average
 * with how the stars spread, the best few reviews, and the way to write
 * one — or change the reader's own. Everything else is a tap away on
 * the full list.
 */
export const ProductReviewsSection = memo(({ item, title, shown }: Props) => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const navigation = useNavigation();
  const reviews = useReviews(item.id, 'top', Math.max(1, shown));
  const { refresh } = reviews;

  // Back from writing one: show it.
  useEffect(
    () => navigation.addListener('focus', refresh),
    [navigation, refresh],
  );

  const onWrite = useCallback(
    () => navigation.navigate('WriteReview', { itemId: item.id }),
    [item.id, navigation],
  );
  const onSeeAll = useCallback(
    () => navigation.navigate('Reviews', { itemId: item.id }),
    [item.id, navigation],
  );
  const [reporting, setReporting] = useState<Review | null>(null);
  const closeReport = useCallback(() => setReporting(null), []);
  // Read again rather than only dropping it, so the next best review takes its place.
  const onReported = useCallback(() => refresh(), [refresh]);
  // Blocking the writer (D-144) takes every review of theirs off, so read again too.
  const safety = useMemberSafety({ onBlocked: onReported });
  const { block } = safety;
  const onBlock = useCallback(
    (review: Review) =>
      block({ kind: 'review', id: review.id, name: review.authorName }),
    [block],
  );

  const summary = reviews.summary ?? {
    average: item.rating.average,
    count: item.rating.count,
    histogram: [0, 0, 0, 0, 0],
  };
  const most = Math.max(1, ...summary.histogram);
  const top = reviews.reviews.slice(0, shown);

  return (
    <VStack gap="md">
      <ShopSectionHeader
        title={title}
        onPressViewAll={summary.count > 0 ? onSeeAll : undefined}
      />

      <Card radius="xl" padding="base">
        {summary.count === 0 ? (
          <HStack align="center" gap="md">
            <Icon as={MessageSquarePlus} size="lg" tint={colors.brandAccent} />
            <VStack flex={1} gap="xxs">
              <AppText variant="bodyStrong">No reviews yet</AppText>
              <AppText variant="micro" color="textSecondary">
                Bought it? Say what you thought — the next person is deciding.
              </AppText>
            </VStack>
          </HStack>
        ) : (
          <HStack align="center" gap="base">
            <VStack gap="xxs" style={styles.average}>
              <AppText variant="h1">{summary.average.toFixed(1)}</AppText>
              <RatingStars value={summary.average} size="sm" />
              <AppText variant="micro" color="textTertiary">
                {`${summary.count} ${
                  summary.count === 1 ? 'review' : 'reviews'
                }`}
              </AppText>
            </VStack>
            <View style={styles.bars}>
              {[5, 4, 3, 2, 1].map(stars => {
                const count = summary.histogram[stars - 1] ?? 0;
                return (
                  <HStack
                    key={stars}
                    align="center"
                    gap="xs"
                    accessibilityLabel={`${stars} stars: ${count}`}
                  >
                    <AppText
                      variant="micro"
                      color="textSecondary"
                      style={styles.starLabel}
                    >
                      {stars}
                    </AppText>
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          { width: `${Math.round((count / most) * 100)}%` },
                        ]}
                      />
                    </View>
                    <AppText
                      variant="micro"
                      color="textTertiary"
                      style={styles.countLabel}
                    >
                      {count}
                    </AppText>
                  </HStack>
                );
              })}
            </View>
          </HStack>
        )}
      </Card>

      {reviews.photos.length > 0 ? (
        // Photos from every review, newest first (D-130).
        <VStack gap="sm">
          <AppText variant="bodyStrong">
            {`Customer photos (${reviews.photoCount})`}
          </AppText>
          <ReviewPhotoStrip
            photos={reviews.photos}
            title={item.title}
            total={reviews.photoCount}
            onPressMore={onSeeAll}
          />
        </VStack>
      ) : null}

      {top.map(review => (
        <ReviewCard
          key={review.id}
          review={review}
          itemTitle={item.title}
          onEdit={review.mine ? onWrite : undefined}
          onReport={setReporting}
          onBlock={onBlock}
        />
      ))}

      <ReportReviewSheet
        itemId={item.id}
        review={reporting}
        onClose={closeReport}
        onReported={onReported}
      />
      {safety.element}

      <HStack gap="sm">
        <View style={half}>
          <Button
            label={reviews.mine ? 'Edit your review' : 'Write a review'}
            variant="brandOutline"
            size="sm"
            fullWidth
            onPress={onWrite}
          />
        </View>
        {summary.count > top.length ? (
          <View style={half}>
            <Button
              label={`See all ${summary.count}`}
              variant="secondary"
              size="sm"
              fullWidth
              onPress={onSeeAll}
            />
          </View>
        ) : null}
      </HStack>
    </VStack>
  );
});

ProductReviewsSection.displayName = 'ProductReviewsSection';

const half = { flex: 1 } as const;
