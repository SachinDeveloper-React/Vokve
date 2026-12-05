import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  fontWeight,
  useTheme,
  useThemedStyles,
  type ThemeShape,
} from '../../theme';
import { moderateScale } from '../../theme/responsive';
import type { ShopFeature } from '../../types/models';
import { withAlpha } from '../../utils/color';
import { Divider } from '../layout/Divider';
import { HStack, VStack } from '../layout/Stack';
import { Icon } from '../media/Icon';
import { AppText } from '../ui/AppText';
import { FEATURE_ICONS } from './productIcons';

interface Props {
  features: readonly ShopFeature[];
}

const GLYPH = moderateScale(32);

const makeStyles = ({ colors, spacing, radius }: ThemeShape) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.xs,
    },
    row: { paddingVertical: spacing.sm },
    glyph: {
      width: GLYPH,
      height: GLYPH,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { fontWeight: fontWeight.semibold },
  });

/**
 * "Key Features": one selling point a row — its tinted glyph, then the
 * word and the line under it, at the small caption size so a list of
 * five reads as one block rather than five headlines.
 */
export const ProductFeatureList = memo(({ features }: Props) => {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();

  return (
    <View style={styles.card}>
      {features.map((feature, index) => {
        const look = FEATURE_ICONS[feature.icon];
        const tint = look.tint(colors);
        return (
          <React.Fragment key={`${feature.title}:${index}`}>
            {index > 0 ? <Divider /> : null}
            <HStack align="center" gap="md" style={styles.row}>
              <View
                style={[
                  styles.glyph,
                  { backgroundColor: withAlpha(tint, 0.12) },
                ]}
              >
                <Icon as={look.icon} size="sm" tint={tint} />
              </View>
              <VStack flex={1} gap="xxs">
                <AppText variant="caption" style={styles.title}>
                  {feature.title}
                </AppText>
                {feature.caption ? (
                  <AppText variant="micro" color="textSecondary">
                    {feature.caption}
                  </AppText>
                ) : null}
              </VStack>
            </HStack>
          </React.Fragment>
        );
      })}
    </View>
  );
});

ProductFeatureList.displayName = 'ProductFeatureList';
