import React, { memo, useCallback, useEffect } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MessageCircleQuestionMark } from 'lucide-react-native';
import { useProductQuestions } from '../../hooks/useProductPage';
import { useTheme } from '../../theme';
import type { ShopItem, ShopQuestion } from '../../types/models';
import { useToast } from '../feedback/Toast';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { ShopSectionHeader } from '../shop/ShopSectionHeader';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useMemberSafety } from '../safety/useMemberSafety';
import { QuestionCard } from './QuestionCard';

interface Props {
  item: ShopItem;
  /** The server's heading (RULES R21). */
  title: string;
  /** How many answered questions are shown before "See all" — the panel's figure. */
  shown: number;
}

/**
 * Questions and answers on the product page (RULES R22): the latest few
 * the team has answered, the reader's own while it waits, and "Ask a
 * question". Nothing anybody asks is public until it is answered.
 */
export const ProductQuestionsSection = memo(({ item, title, shown }: Props) => {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const toast = useToast();
  const questions = useProductQuestions(item.id, Math.max(1, shown));
  const { refresh, remove } = questions;

  // Back from asking one: show it, waiting.
  useEffect(
    () => navigation.addListener('focus', refresh),
    [navigation, refresh],
  );

  const onAsk = useCallback(
    () => navigation.navigate('AskQuestion', { itemId: item.id }),
    [item.id, navigation],
  );
  const onSeeAll = useCallback(
    () => navigation.navigate('ProductQuestions', { itemId: item.id }),
    [item.id, navigation],
  );
  const onDelete = useCallback(
    async (question: ShopQuestion) => {
      try {
        await remove(question.id);
        toast.show({ title: 'Question deleted', tone: 'info' });
      } catch (caught) {
        toast.show({
          title: "Couldn't delete it",
          message: (caught as Error).message,
          tone: 'warning',
        });
      }
    },
    [remove, toast],
  );
  // Report or block the asker (D-144); a block takes their questions off.
  const safety = useMemberSafety({ onBlocked: refresh });
  const { open: openSafety } = safety;
  const onMore = useCallback(
    (question: ShopQuestion) =>
      openSafety({
        kind: 'question',
        id: question.id,
        name: question.authorName,
      }),
    [openSafety],
  );

  const mine = questions.questions.filter(
    row => row.mine && row.status !== 'answered',
  );
  const answered = questions.questions
    .filter(row => row.status === 'answered')
    .slice(0, shown);
  const empty = mine.length === 0 && answered.length === 0;

  return (
    <VStack gap="md">
      <ShopSectionHeader
        title={title}
        onPressViewAll={questions.total > 0 ? onSeeAll : undefined}
      />

      {empty && !questions.isLoading ? (
        <Card radius="xl" padding="base">
          <HStack align="center" gap="md">
            <Icon
              as={MessageCircleQuestionMark}
              size="lg"
              tint={colors.brandAccent}
            />
            <VStack flex={1} gap="xxs">
              <AppText variant="bodyStrong">Have a question?</AppText>
              <AppText variant="micro" color="textSecondary">
                Ask about size, material or use — the VOKVE team answers here.
              </AppText>
            </VStack>
          </HStack>
        </Card>
      ) : null}

      {[...mine, ...answered].map(question => (
        <QuestionCard
          key={question.id}
          question={question}
          onDelete={question.mine ? onDelete : undefined}
          onMore={onMore}
        />
      ))}
      {safety.element}

      <HStack gap="sm">
        <View style={half}>
          <Button
            label="Ask a question"
            variant="brandOutline"
            size="sm"
            fullWidth
            onPress={onAsk}
          />
        </View>
        {questions.total > answered.length ? (
          <View style={half}>
            <Button
              label={`See all ${questions.total}`}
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

ProductQuestionsSection.displayName = 'ProductQuestionsSection';

const half = { flex: 1 } as const;
