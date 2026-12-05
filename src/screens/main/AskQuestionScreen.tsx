import React, { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useToast } from '../../components/feedback/Toast';
import { TextArea } from '../../components/form/TextArea';
import { HistoryHeader } from '../../components/history/HistoryHeader';
import { HStack, VStack } from '../../components/layout/Stack';
import { AppImage } from '../../components/media/AppImage';
import { Emoji } from '../../components/media/Emoji';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Screen } from '../../components/ui/Screen';
import { shopApi } from '../../services/api/endpoints';
import { toApiError } from '../../services/api/errors';
import { useCoinBalance } from '../../stores/coinsStore';
import { useShopItem } from '../../stores/shopStore';
import { useThemedStyles, type ThemeShape } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { RootStackScreenProps } from '../../types/navigation';

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl, gap: spacing.md },
  });

/** The server's floor and ceiling, mirrored so the form can say so before sending. */
const MIN_QUESTION = 10;
const MAX_QUESTION = 300;

/**
 * Ask the shop about a product (RULES R22). It goes to the team, not on
 * the page: the answer is published with it, and the asker is told.
 */
export const AskQuestionScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation();
  const route = useRoute<RootStackScreenProps<'AskQuestion'>['route']>();
  const { itemId } = route.params;
  const toast = useToast();
  const balance = useCoinBalance();
  const item = useShopItem(itemId);

  const [question, setQuestion] = useState('');
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('ProductDetail', { id: itemId });
  }, [itemId, navigation]);

  const trimmed = question.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < MIN_QUESTION;

  const onSubmit = useCallback(async () => {
    if (trimmed.length < MIN_QUESTION) {
      setError(`Ask in a sentence — at least ${MIN_QUESTION} characters.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await shopApi.askQuestion(itemId, trimmed);
      toast.show({
        title: 'Question sent',
        message: "The team will answer it here, and we'll let you know.",
        tone: 'success',
      });
      onPressBack();
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(apiError.fieldErrors.question ?? apiError.message);
      setSubmitting(false);
    }
  }, [itemId, onPressBack, toast, trimmed]);

  return (
    <Screen edges={['top']}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <HistoryHeader
          coins={balance}
          onPressBack={onPressBack}
          title="Ask a question"
          subtitle={item?.title ?? ' '}
        />

        {item ? (
          <Card radius="xl" padding="base">
            <HStack align="center" gap="md">
              <AppImage
                uri={item.images[0]}
                width={moderateScale(48)}
                height={moderateScale(48)}
                radius="md"
                resizeMode="cover"
                fallback={
                  <Emoji size={moderateScale(32)} label={item.title}>
                    {item.emoji}
                  </Emoji>
                }
              />
              <VStack flex={1} gap="xxs">
                <AppText variant="bodyStrong">{item.title}</AppText>
                <AppText variant="micro" color="textTertiary">
                  Shown with your first name once it is answered.
                </AppText>
              </VStack>
            </HStack>
          </Card>
        ) : null}

        <Card radius="xl" padding="base">
          <VStack gap="md">
            <TextArea
              label="Your question"
              value={question}
              onChangeText={setQuestion}
              placeholder="Does it run true to size? Is it machine washable?"
              rows={4}
              maxLength={MAX_QUESTION}
              showCount
              error={
                tooShort
                  ? `Ask in a sentence — at least ${MIN_QUESTION} characters.`
                  : undefined
              }
              accessibilityLabel="Your question"
            />
            <AppText variant="micro" color="textTertiary">
              About an order you placed — a delivery, a refund? Support can help
              with that faster.
            </AppText>
          </VStack>
        </Card>

        {error ? (
          <AppText variant="caption" color="destructive" center>
            {error}
          </AppText>
        ) : null}

        <Button
          label="Send question"
          variant="brand"
          fullWidth
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={onSubmit}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
};
