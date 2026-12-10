import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { ImagePlus, Trash2, X } from 'lucide-react-native';
import { ActionSheet } from '../../components/disclosure/ActionSheet';
import { useToast } from '../../components/feedback/Toast';
import { Input } from '../../components/form/Input';
import { Pressable } from '../../components/form/Pressable';
import { TextArea } from '../../components/form/TextArea';
import { HistoryHeader } from '../../components/history/HistoryHeader';
import { HStack, VStack } from '../../components/layout/Stack';
import { AppImage } from '../../components/media/AppImage';
import { Emoji } from '../../components/media/Emoji';
import { Icon } from '../../components/media/Icon';
import { RatingPicker } from '../../components/shop/RatingStars';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Screen } from '../../components/ui/Screen';
import { shopApi } from '../../services/api/endpoints';
import { toApiError } from '../../services/api/errors';
import { pickReviewPhotos } from '../../services/imagePicker';
import { useCoinBalance } from '../../stores/coinsStore';
import { useShopItem, useShopStore } from '../../stores/shopStore';
import { useTheme, useThemedStyles, type ThemeShape } from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { Review, ReviewPage, ReviewPhoto } from '../../types/models';
import { withAlpha } from '../../utils/color';
import type { RootStackScreenProps } from '../../types/navigation';

const PHOTO = moderateScale(76);

const makeStyles = ({ spacing, colors, radius }: ThemeShape) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.xxxl, gap: spacing.md },
    photo: { width: PHOTO, gap: spacing.xxs },
    well: {
      width: PHOTO,
      height: PHOTO,
      borderRadius: radius.md,
      overflow: 'hidden',
      backgroundColor: colors.muted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    add: {
      width: PHOTO,
      height: PHOTO,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xxs,
    },
    remove: {
      position: 'absolute',
      top: spacing.xxs,
      right: spacing.xxs,
      width: moderateScale(22),
      height: moderateScale(22),
      borderRadius: moderateScale(11),
      alignItems: 'center',
      justifyContent: 'center',
    },
    busy: {
      ...StyleSheet.absoluteFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

/**
 * A photo on the form: one already on the review, with the team's verdict,
 * or one just picked — uploading, then uploaded and waiting to be saved
 * with the review.
 */
interface DraftPhoto {
  key: string;
  /** The server's id once uploaded; null while the upload is out. */
  id: string | null;
  uri: string | null;
  status: ReviewPhoto['status'] | 'new' | 'uploading';
}

const STATUS_LABEL: Partial<Record<DraftPhoto['status'], string>> = {
  pending: 'Being checked',
  rejected: 'Not approved',
};

/** The server's floor and ceiling for the words, mirrored so the form can say so before sending. */
const MIN_BODY = 10;
const MAX_BODY = 1000;
const MAX_TITLE = 80;

/**
 * Write a review, or change the one already written (RULES R15): stars,
 * a title if wanted, the words. One per item, so opening this with a
 * review on file edits it — and offers to delete it.
 */
export const WriteReviewScreen = () => {
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation();
  const route = useRoute<RootStackScreenProps<'WriteReview'>['route']>();
  const { itemId } = route.params;
  const toast = useToast();
  const balance = useCoinBalance();
  const item = useShopItem(itemId);
  const hydrateCatalogue = useShopStore(s => s.hydrateFromServer);

  const [existing, setExisting] = useState<Review | null>(null);
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isSubmitting, setSubmitting] = useState(false);
  const [isDeleteOpen, setDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { colors } = useTheme();
  // Photos (D-130): what the panel allows, and the ones on the form.
  const [rules, setRules] = useState<ReviewPage['photoRules'] | null>(null);
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const uploading = photos.some(photo => photo.status === 'uploading');

  // A review already on file fills the form: this is an edit.
  useEffect(() => {
    let cancelled = false;
    shopApi
      .reviews(itemId, { limit: 1 })
      .then(page => {
        if (cancelled) return;
        setRules(page.photoRules ?? null);
        if (!page.mine) return;
        setPhotos(
          (page.mine.photos ?? []).map(photo => ({
            key: photo.id,
            id: photo.id,
            uri: photo.url,
            status: photo.status,
          })),
        );
        setExisting(page.mine);
        setRating(page.mine.rating);
        setTitle(page.mine.title ?? '');
        setBody(page.mine.body);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  const onPressBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('ProductDetail', { id: itemId });
  }, [itemId, navigation]);

  const trimmed = body.trim();
  const bodyError =
    trimmed.length > 0 && trimmed.length < MIN_BODY
      ? `Say a little more — at least ${MIN_BODY} characters.`
      : null;
  const canSubmit =
    rating > 0 && trimmed.length >= MIN_BODY && !isSubmitting && !uploading;
  // A photo the team turned down never shows again, so it does not count.
  const kept = photos.filter(photo => photo.status !== 'rejected');
  const room = Math.max(0, (rules?.max ?? 0) - kept.length);

  const onAddPhotos = useCallback(async () => {
    if (room === 0) return;
    const picked = await pickReviewPhotos(room);
    if (picked.status === 'cancelled') return;
    if (picked.status !== 'picked') {
      toast.show({
        title: "Couldn't add photos",
        message:
          picked.status === 'denied'
            ? 'Allow VOKVE to use your photos in Settings.'
            : picked.message,
        tone: 'warning',
      });
      return;
    }
    const drafts = picked.images.map((image, index) => ({
      key: `new-${Date.now()}-${index}`,
      id: null,
      uri: image.uri,
      status: 'uploading' as const,
    }));
    setPhotos(current => [...current, ...drafts]);
    // One at a time: a phone on a slow network sends the first while the
    // member is still choosing words, and a failure names the one it was.
    for (const [index, image] of picked.images.entries()) {
      const key = drafts[index].key;
      try {
        const sent = await shopApi.uploadReviewPhoto(itemId, {
          contentType: image.contentType,
          data: image.data,
        });
        setPhotos(current =>
          current.map(photo =>
            photo.key === key
              ? {
                  ...photo,
                  id: sent.id,
                  uri: photo.uri ?? sent.url,
                  status: 'new',
                }
              : photo,
          ),
        );
      } catch (caught) {
        setPhotos(current => current.filter(photo => photo.key !== key));
        toast.show({
          title: "Couldn't upload a photo",
          message: toApiError(caught).message,
          tone: 'warning',
        });
      }
    }
  }, [itemId, room, toast]);

  const onRemovePhoto = useCallback(
    (key: string) =>
      setPhotos(current => current.filter(photo => photo.key !== key)),
    [],
  );

  const onSubmit = useCallback(async () => {
    if (!canSubmit) {
      setError(
        rating === 0
          ? 'Tap a star to rate it.'
          : uploading
          ? 'Wait for your photos to finish uploading.'
          : bodyError,
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await shopApi.writeReview(itemId, {
        rating,
        title: title.trim() || null,
        body: trimmed,
        // Sent only where photos are on — an older review keeps its own
        // when the panel has turned them off since.
        ...(rules && rules.max > 0
          ? {
              photos: kept
                .map(photo => photo.id)
                .filter((id): id is string => id !== null),
            }
          : {}),
      });
      hydrateCatalogue();
      toast.show({
        title: existing ? 'Review updated' : 'Thanks for your review',
        message: item?.title,
        tone: 'success',
      });
      onPressBack();
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(
        apiError.fieldErrors.body ??
          apiError.fieldErrors.title ??
          apiError.message,
      );
      setSubmitting(false);
    }
  }, [
    bodyError,
    canSubmit,
    existing,
    hydrateCatalogue,
    item?.title,
    itemId,
    kept,
    onPressBack,
    rating,
    rules,
    title,
    toast,
    trimmed,
    uploading,
  ]);

  const onDelete = useCallback(async () => {
    setSubmitting(true);
    try {
      await shopApi.deleteReview(itemId);
      hydrateCatalogue();
      toast.show({ title: 'Review deleted', tone: 'info' });
      onPressBack();
    } catch (caught) {
      setError(toApiError(caught).message);
      setSubmitting(false);
    }
  }, [hydrateCatalogue, itemId, onPressBack, toast]);

  const deleteActions = useMemo(
    () => [
      {
        label: 'Delete my review',
        icon: Trash2,
        destructive: true,
        onPress: onDelete,
      },
    ],
    [onDelete],
  );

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
          title={existing ? 'Edit your review' : 'Write a review'}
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
                  Your name shows as your first name only.
                </AppText>
              </VStack>
            </HStack>
          </Card>
        ) : null}

        <Card radius="xl" padding="base">
          <VStack gap="md">
            <AppText variant="label" color="textSecondary">
              Your rating
            </AppText>
            <RatingPicker value={rating} onChange={setRating} />
          </VStack>
        </Card>

        <Card radius="xl" padding="base">
          <VStack gap="md">
            <Input
              label="Title (optional)"
              value={title}
              onChangeText={setTitle}
              placeholder="Sum it up in a few words"
              maxLength={MAX_TITLE}
              accessibilityLabel="Review title"
            />
            <TextArea
              label="Your review"
              value={body}
              onChangeText={setBody}
              placeholder="How does it fit? Does it last? What surprised you?"
              rows={5}
              maxLength={MAX_BODY}
              showCount
              error={bodyError ?? undefined}
              accessibilityLabel="Review text"
            />
          </VStack>
        </Card>

        {rules && rules.max > 0 ? (
          <Card radius="xl" padding="base">
            <VStack gap="md">
              <VStack gap="xxs">
                <AppText variant="label" color="textSecondary">
                  Add photos (optional)
                </AppText>
                <AppText variant="micro" color="textTertiary">
                  {rules.needsApproval
                    ? `Up to ${rules.max}. They show once the VOKVE team has checked them.`
                    : `Up to ${rules.max} — how it looks and fits, in real life.`}
                </AppText>
              </VStack>
              <HStack gap="sm" wrap>
                {photos.map(photo => (
                  <VStack key={photo.key} style={styles.photo}>
                    <View style={styles.well}>
                      {photo.uri && photo.status !== 'rejected' ? (
                        <AppImage
                          uri={photo.uri}
                          width={PHOTO}
                          height={PHOTO}
                          radius="none"
                          resizeMode="cover"
                        />
                      ) : (
                        <Icon as={X} size="md" color="textTertiary" />
                      )}
                      {photo.status === 'uploading' ? (
                        <View
                          style={[
                            styles.busy,
                            { backgroundColor: withAlpha(colors.card, 0.55) },
                          ]}
                        >
                          <ActivityIndicator color={colors.primary} />
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => onRemovePhoto(photo.key)}
                          feedback="opacity"
                          visualSize={22}
                          accessibilityRole="button"
                          accessibilityLabel="Remove this photo"
                          style={[
                            styles.remove,
                            {
                              backgroundColor: withAlpha(
                                colors.foreground,
                                0.6,
                              ),
                            },
                          ]}
                        >
                          <Icon as={X} size={12} tint={colors.background} />
                        </Pressable>
                      )}
                    </View>
                    {STATUS_LABEL[photo.status] ? (
                      <AppText
                        variant="miniMicro"
                        color={
                          photo.status === 'rejected'
                            ? 'destructive'
                            : 'textTertiary'
                        }
                        numberOfLines={1}
                      >
                        {STATUS_LABEL[photo.status]}
                      </AppText>
                    ) : null}
                  </VStack>
                ))}
                {room > 0 ? (
                  <Pressable
                    onPress={onAddPhotos}
                    feedback="opacity"
                    accessibilityRole="button"
                    accessibilityLabel="Add photos to your review"
                    style={styles.add}
                  >
                    <Icon as={ImagePlus} size="md" color="primary" />
                    <AppText variant="miniMicro" color="primary">
                      Add
                    </AppText>
                  </Pressable>
                ) : null}
              </HStack>
            </VStack>
          </Card>
        ) : null}

        {error ? (
          <AppText variant="caption" color="destructive" center>
            {error}
          </AppText>
        ) : null}

        <Button
          label={existing ? 'Save changes' : 'Post review'}
          variant="brand"
          fullWidth
          loading={isSubmitting}
          disabled={isSubmitting}
          onPress={onSubmit}
        />
        {existing ? (
          <Button
            label="Delete review"
            variant="secondary"
            fullWidth
            disabled={isSubmitting}
            onPress={() => setDeleteOpen(true)}
          />
        ) : null}
      </KeyboardAwareScrollView>

      <ActionSheet
        visible={isDeleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your review?"
        message="It comes off the item straight away. You can write another later."
        actions={deleteActions}
        cancelLabel="Keep it"
      />
    </Screen>
  );
};
