import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ban } from 'lucide-react-native';
import { useToast } from '../../components/feedback/Toast';
import { HistoryHeader } from '../../components/history/HistoryHeader';
import { Divider } from '../../components/layout/Divider';
import { HStack, VStack } from '../../components/layout/Stack';
import { Avatar } from '../../components/media/Avatar';
import { Icon } from '../../components/media/Icon';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadState } from '../../components/ui/LoadState';
import { Screen } from '../../components/ui/Screen';
import { useServerRead } from '../../hooks/useServerRead';
import { accountApi } from '../../services/api/endpoints';
import { toApiError } from '../../services/api/errors';
import { useCoinBalance } from '../../stores/coinsStore';
import { useThemedStyles, type ThemeShape } from '../../theme';
import type { BlockedMember } from '../../types/models';
import { formatRelativeDay } from '../../utils/format';

const makeStyles = ({ spacing }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl, gap: spacing.md },
  });

/**
 * The members the reader has blocked (D-144), and the way to unblock one.
 *
 * Reached from Privacy & data. Blocking happens where the member was seen
 * — a review, a question, a leaderboard or a challenge — so this screen
 * only lists and undoes.
 */
export const BlockedMembersScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation();
  const toast = useToast();
  const balance = useCoinBalance();
  const blocks = useServerRead('account:blocks', () => accountApi.blocks());
  const { reload } = blocks;
  // Gone from the list the moment the server agrees, before the read back.
  const [unblocked, setUnblocked] = useState<string[]>([]);
  const [working, setWorking] = useState<string | null>(null);

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('Privacy');
  }, [navigation]);

  const onUnblock = useCallback(
    async (member: BlockedMember) => {
      setWorking(member.id);
      try {
        await accountApi.unblock(member.id);
        setUnblocked(current => [...current, member.id]);
        toast.show({
          title: `${member.name} is unblocked`,
          message: 'Their reviews, questions, name and photo show again.',
          tone: 'success',
        });
        reload();
      } catch (caught) {
        toast.show({
          title: "Couldn't unblock them",
          message: toApiError(caught).message,
          tone: 'warning',
        });
      } finally {
        setWorking(null);
      }
    },
    [reload, toast],
  );

  const members = (blocks.data ?? []).filter(
    member => !unblocked.includes(member.id),
  );

  return (
    <Screen edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <HistoryHeader
          coins={balance}
          onPressBack={onPressBack}
          title="Blocked members"
          subtitle="People whose reviews, questions, name and photo you have hidden"
        />

        {blocks.data === null ? (
          <LoadState
            loading={blocks.loading}
            title="Couldn't load your blocked members"
            message={blocks.error}
            onRetry={reload}
          />
        ) : members.length === 0 ? (
          <Card radius="xl" padding="base">
            <EmptyState
              title="You haven't blocked anyone"
              message="To block someone, tap Block on their review, the … on their question, or their row on a leaderboard or challenge."
              icon={<Icon as={Ban} size="xl" color="textTertiary" />}
            />
          </Card>
        ) : (
          <Card radius="xl" padding="base">
            <VStack gap="sm">
              {members.map((member, index) => (
                <React.Fragment key={member.id}>
                  {index > 0 ? <Divider /> : null}
                  <HStack align="center" gap="md" py="xs">
                    <Avatar
                      name={member.name}
                      uri={member.avatarUrl}
                      size="sm"
                    />
                    <VStack flex={1} gap="xxs">
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {member.name}
                      </AppText>
                      <AppText variant="micro" color="textSecondary">
                        {`Blocked ${formatRelativeDay(member.blockedAt)}`}
                      </AppText>
                    </VStack>
                    <Button
                      label="Unblock"
                      variant="secondary"
                      size="sm"
                      loading={working === member.id}
                      disabled={working !== null}
                      onPress={() => onUnblock(member)}
                    />
                  </HStack>
                </React.Fragment>
              ))}
            </VStack>
          </Card>
        )}

        <AppText variant="micro" color="textTertiary">
          Blocked members aren't told. Their place on a leaderboard or in a
          challenge stays, shown as "Blocked member". To tell us about
          something harmful, use Report as well.
        </AppText>
      </ScrollView>
    </Screen>
  );
};
