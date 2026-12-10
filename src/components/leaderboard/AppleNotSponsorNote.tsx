import React, { memo } from 'react';
import { Platform } from 'react-native';
import { AppText } from '../ui/AppText';

/** The words App Review looks for under a contest's rules (guideline 5.3.2). */
export const APPLE_NOT_SPONSOR_TEXT =
  'Apple is not a sponsor of, and is not involved in, VOKVE challenges, the leaderboard or their prizes.';

/**
 * The App Store's line for contests (D-140): challenges and the leaderboard
 * pay coins that buy real goods, which makes them contests in App Review's
 * eyes, and the rules must say Apple is not behind them.
 *
 * iPhone only. Naming Apple on Android reads oddly, and naming another
 * platform in the iOS build is a rejection of its own (guideline 2.3.10),
 * so this is not a line both builds share.
 */
export const AppleNotSponsorNote = memo(() => {
  if (Platform.OS !== 'ios') return null;
  return (
    <AppText variant="miniMicro" color="textTertiary" center>
      {APPLE_NOT_SPONSOR_TEXT}
    </AppText>
  );
});

AppleNotSponsorNote.displayName = 'AppleNotSponsorNote';
