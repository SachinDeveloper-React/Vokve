import React, { memo, useCallback } from 'react';
import { StyleSheet } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import type { ShopQuestion } from '../../types/models';
import { withAlpha } from '../../utils/color';
import { formatRelativeDay } from '../../utils/format';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Pressable } from '../form/Pressable';

interface Props {
  question: ShopQuestion;
  /** Offered on the reader's own question. */
  onDelete?: (question: ShopQuestion) => void;
}

const makeStyles = ({ colors, spacing, radius }: ThemeShape) =>
  StyleSheet.create({
    mark: {
      width: 22,
      height: 22,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    q: { backgroundColor: withAlpha(colors.brandAccent, 0.14) },
    a: { backgroundColor: withAlpha(colors.success, 0.14) },
    qText: { color: colors.brandAccent, fontWeight: '800' },
    aText: { color: colors.success, fontWeight: '800' },
    pill: {
      alignSelf: 'flex-start',
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: radius.pill,
    },
  });

/**
 * One question and its answer: "Q" and "A", who answered and when. The
 * reader's own carries where it stands — waiting for the team, or not
 * published — and a way to take it down.
 */
export const QuestionCard = memo(({ question, onDelete }: Props) => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const remove = useCallback(() => onDelete?.(question), [onDelete, question]);
  const waiting = question.status === 'pending';
  const refused = question.status === 'rejected';

  return (
    <Card radius="xl" padding="base">
      <VStack gap="sm">
        <HStack align="start" gap="sm">
          <HStack
            style={[styles.mark, styles.q]}
            justify="center"
            align="center"
          >
            <AppText variant="micro" style={styles.qText}>
              Q
            </AppText>
          </HStack>
          <VStack flex={1} gap="xxs">
            <AppText variant="bodyStrong">{question.question}</AppText>
            <AppText variant="miniMicro" color="textTertiary">
              {question.mine
                ? `You asked · ${formatRelativeDay(question.askedAt)}`
                : `${question.authorName} · ${formatRelativeDay(
                    question.askedAt,
                  )}`}
            </AppText>
          </VStack>
          {question.mine && onDelete ? (
            <Pressable
              onPress={remove}
              feedback="opacity"
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Delete my question"
            >
              <Icon as={Trash2} size="sm" color="textTertiary" />
            </Pressable>
          ) : null}
        </HStack>

        {question.answer ? (
          <HStack align="start" gap="sm">
            <HStack
              style={[styles.mark, styles.a]}
              justify="center"
              align="center"
            >
              <AppText variant="micro" style={styles.aText}>
                A
              </AppText>
            </HStack>
            <VStack flex={1} gap="xxs">
              <AppText variant="caption">{question.answer}</AppText>
              <AppText variant="miniMicro" color="textTertiary">
                {`${question.answeredBy ?? 'VOKVE team'}${
                  question.answeredAt
                    ? ` · ${formatRelativeDay(question.answeredAt)}`
                    : ''
                }`}
              </AppText>
            </VStack>
          </HStack>
        ) : waiting || refused ? (
          <HStack
            style={[
              styles.pill,
              {
                backgroundColor: withAlpha(
                  refused ? colors.textTertiary : colors.warning,
                  0.14,
                ),
              },
            ]}
          >
            <AppText
              variant="miniMicro"
              color={refused ? 'textSecondary' : 'warning'}
            >
              {refused
                ? 'Not published — for an order, ask Support'
                : 'Waiting for an answer · we will notify you'}
            </AppText>
          </HStack>
        ) : null}
      </VStack>
    </Card>
  );
});

QuestionCard.displayName = 'QuestionCard';
