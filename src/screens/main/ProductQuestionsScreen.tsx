import React, { useCallback, useEffect, useMemo } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useToast } from '../../components/feedback/Toast';
import { HistoryHeader } from '../../components/history/HistoryHeader';
import { VStack } from '../../components/layout/Stack';
import { QuestionCard } from '../../components/product/QuestionCard';
import { useMemberSafety } from '../../components/safety/useMemberSafety';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Screen } from '../../components/ui/Screen';
import { useProductQuestions } from '../../hooks/useProductPage';
import { useCoinBalance } from '../../stores/coinsStore';
import { useShopItem } from '../../stores/shopStore';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import type { ShopQuestion } from '../../types/models';
import type { RootStackScreenProps } from '../../types/navigation';

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl },
    header: { gap: spacing.md, paddingBottom: spacing.md },
    row: { paddingBottom: spacing.sm },
    footer: {
      paddingVertical: spacing.lg,
      alignItems: 'center',
      gap: spacing.sm,
    },
    empty: { paddingVertical: spacing.xl },
  });

/**
 * Every answered question about a product, newest answer first, with the
 * reader's own at the top while they wait — and the way to ask another
 * (RULES R22).
 */
export const ProductQuestionsScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const navigation = useNavigation();
  const route = useRoute<RootStackScreenProps<'ProductQuestions'>['route']>();
  const { itemId } = route.params;
  const balance = useCoinBalance();
  const item = useShopItem(itemId);
  const toast = useToast();
  const questions = useProductQuestions(itemId);
  const { refresh, remove } = questions;

  useEffect(
    () => navigation.addListener('focus', refresh),
    [navigation, refresh],
  );

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('ProductDetail', { id: itemId });
  }, [itemId, navigation]);
  const onAsk = useCallback(
    () => navigation.navigate('AskQuestion', { itemId }),
    [itemId, navigation],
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

  const renderItem = useCallback<ListRenderItem<ShopQuestion>>(
    ({ item: question }) => (
      <View style={styles.row}>
        <QuestionCard
          question={question}
          onDelete={question.mine ? onDelete : undefined}
          onMore={onMore}
        />
      </View>
    ),
    [onDelete, onMore, styles.row],
  );

  const header = useMemo(
    () => (
      <View style={styles.header}>
        <HistoryHeader
          coins={balance}
          onPressBack={onPressBack}
          title="Questions & answers"
          subtitle={item?.title ?? ' '}
        />
        <Button
          label="Ask a question"
          variant="brand"
          fullWidth
          onPress={onAsk}
        />
        {questions.total > 0 ? (
          <AppText variant="micro" color="textTertiary">
            {`${questions.total} answered ${
              questions.total === 1 ? 'question' : 'questions'
            }`}
          </AppText>
        ) : null}
      </View>
    ),
    [balance, item?.title, onAsk, onPressBack, questions.total, styles.header],
  );

  const empty = useMemo(() => {
    if (questions.isLoading) {
      return (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    if (questions.error) {
      return (
        <Card radius="xl" style={styles.empty}>
          <EmptyState
            title="Couldn't load questions"
            message={questions.error}
            actionLabel="Try again"
            onAction={refresh}
          />
        </Card>
      );
    }
    return (
      <Card radius="xl" style={styles.empty}>
        <EmptyState
          title="No questions yet"
          message="Ask about size, material or use — the VOKVE team answers here."
          actionLabel="Ask the first question"
          onAction={onAsk}
        />
      </Card>
    );
  }, [
    colors.primary,
    onAsk,
    questions.error,
    questions.isLoading,
    refresh,
    styles.empty,
  ]);

  const footer = useMemo(
    () =>
      questions.isLoadingMore ? (
        <VStack style={styles.footer}>
          <ActivityIndicator color={colors.primary} />
        </VStack>
      ) : null,
    [colors.primary, questions.isLoadingMore, styles.footer],
  );

  return (
    <Screen edges={['top']}>
      <FlashList
        data={questions.questions}
        renderItem={renderItem}
        keyExtractor={question => question.id}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        onEndReached={questions.loadMore}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      />
      {safety.element}
    </Screen>
  );
};
