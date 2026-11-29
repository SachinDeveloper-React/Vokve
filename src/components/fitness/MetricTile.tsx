import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { spacing } from '../../theme';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { IconBadge } from '../ui/IconBadge';
import { Icon } from '../media/Icon';
import { Pressable } from '../form/Pressable';

interface Props {
  icon: LucideIcon;
  label: string;
  value: string;
  /** Icon and value colour. Pass a theme token, not a literal. */
  tint: string;
  onPress?: () => void;
}

/**
 * One metric in the row under the step goal.
 *
 * The tint is decoration, never the identity of the tile: the icon glyph and
 * the label carry that. Two of these accents are indistinguishable to a
 * red-green colourblind reader, which is only acceptable because neither the
 * glyph nor the label depends on telling them apart.
 *
 * Four of these share a row on a phone, so a tile is about 80pt wide on a
 * 390pt iPhone. The card's usual 16pt side padding left under 50pt for the
 * words, and iOS's wider system font broke "Distance" before its last
 * letter. The sides are tight here instead, and label and value each keep
 * to one line, shrinking a little under a large text-size setting rather
 * than wrapping.
 */
export const MetricTile = memo(
  ({ icon, label, value, tint, onPress }: Props) => {
    const body = (
      <>
        <IconBadge icon={icon} tint={tint} size="sm" />
        <AppText
          variant="micro"
          color="textSecondary"
          center
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {label}
        </AppText>
        <View style={styles.valueRow}>
          <AppText
            variant="micro"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={[styles.value, { color: tint }]}
          >
            {value}
          </AppText>
          {onPress ? <Icon as={ChevronRight} size="sm" tint={tint} /> : null}
        </View>
      </>
    );

    if (!onPress) {
      return (
        <Card elevation="low" style={styles.card}>
          {body}
        </Card>
      );
    }

    return (
      <Pressable
        onPress={onPress}
        feedback="scale"
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value}`}
      >
        <Card elevation="low" style={styles.card}>
          {body}
        </Card>
      </Pressable>
    );
  },
);

MetricTile.displayName = 'MetricTile';

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    maxWidth: '100%',
  },
  value: { flexShrink: 1 },
});
