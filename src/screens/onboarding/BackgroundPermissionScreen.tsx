import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  BatteryCharging,
  Coins,
  Footprints,
  Power,
  ToggleRight,
} from 'lucide-react-native';
import { PermissionStepLayout } from '../../components';
import { usePermissionStep } from '../../navigation/permissionsFlow';
import { recordPermissionAnswer } from '../../services/permissions';
import {
  backgroundAsk,
  improveBackgroundCounting,
  markBackgroundAsked,
  type BackgroundAsk,
} from '../../services/steps';
import { useBackgroundRestrictions } from '../../stores/stepsStore';
import { useTheme } from '../../theme';

interface ViewProps {
  /** In the set-up: which screen this is, and of how many. */
  step?: number;
  total?: number;
  onDone: () => void;
}

const makerOf = (name: string | undefined) =>
  name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Some';

/**
 * Counting that survives a swipe from Recents (D-132). Phones from makers
 * that kill background apps — Tecno, Xiaomi, Oppo, Vivo, Samsung… — stop
 * the step service when Vokve is swiped away, and the steps that come back
 * later in one go are not verified, so they earn nothing.
 *
 * Two asks, one at a time: the system's own one-tap battery dialog, then
 * the maker's autostart page, which has no dialog and cannot be read, so it
 * counts as done once it has been opened. The phone is asked again on every
 * return to the app — from the dialog, from the settings page — and the
 * screen moves on by itself once there is nothing left to ask.
 */
const BackgroundPermissionView = ({ step, total, onDone }: ViewProps) => {
  const { colors } = useTheme();
  const background = useBackgroundRestrictions();
  const [ask, setAsk] = useState<BackgroundAsk>(() =>
    background && !background.batteryOptimizationEnabled
      ? 'autostart'
      : 'battery',
  );
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);
  const finished = useRef(false);

  const finish = useCallback(
    (outcome: 'granted' | 'skipped' | null) => {
      if (finished.current) return;
      finished.current = true;
      if (outcome) recordPermissionAnswer('background', outcome);
      onDone();
    },
    [onDone],
  );

  const recheck = useCallback(async () => {
    const now = await backgroundAsk();
    if (finished.current) return;
    if (now === null) {
      finish(asked.current ? 'granted' : null);
    } else {
      setAsk(now);
    }
  }, [finish]);

  useEffect(() => {
    markBackgroundAsked();
    recheck();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') recheck();
    });
    return () => subscription.remove();
  }, [recheck]);

  const onAllow = useCallback(async () => {
    asked.current = true;
    setBusy(true);
    try {
      await improveBackgroundCounting();
    } finally {
      setBusy(false);
    }
    // The autostart page counts as done once opened; the battery answer
    // arrives with the return to the app.
    recheck();
  }, [recheck]);

  const onSkip = useCallback(() => finish('skipped'), [finish]);

  const maker = makerOf(background?.manufacturer || background?.brand);

  return ask === 'battery' ? (
    <PermissionStepLayout
      step={step}
      total={total}
      icon={BatteryCharging}
      tint={colors.avatarGreen}
      title="Keep counting in the background"
      message="Your phone closes apps in the background to save battery. Let Vokve keep running so no walk goes uncounted."
      points={[
        {
          icon: Footprints,
          text: 'Steps keep counting after you swipe Vokve away',
        },
        {
          icon: Coins,
          text: 'Steps counted as you walk are verified and earn coins',
        },
        {
          icon: BatteryCharging,
          text: "Light on battery: the phone's own step counter does the work",
        },
      ]}
      allowLabel="Allow"
      onAllow={onAllow}
      busy={busy}
      onSkip={onSkip}
      footnote="Android will ask to let Vokve always run in the background."
    />
  ) : (
    <PermissionStepLayout
      step={step}
      total={total}
      icon={Power}
      tint={colors.avatarGreen}
      title="One more switch"
      message={`${maker} phones also stop apps that are not allowed to start on their own. Vokve opens the page — switch Vokve on there.`}
      points={[
        {
          icon: ToggleRight,
          text: 'Find Vokve on the page and turn it on',
        },
        {
          icon: Footprints,
          text: 'Counting then comes back by itself after a swipe or a restart',
        },
        {
          icon: Coins,
          text: 'Every step counted on time earns its coins',
        },
      ]}
      allowLabel="Open settings"
      onAllow={onAllow}
      busy={busy}
      onSkip={onSkip}
      footnote="Android has no pop-up for this one, so it is a switch on that page."
    />
  );
};

/** In the set-up after sign-in, after physical activity (D-54, D-132). */
export const BackgroundPermissionScreen = () => {
  const { position, total, next } = usePermissionStep('background');
  const onDone = useCallback(() => next(), [next]);
  return (
    <BackgroundPermissionView step={position} total={total} onDone={onDone} />
  );
};

/**
 * The same ask over the app, on every launch until the phone allows it
 * (`useBackgroundAsk`). "Not now" closes it — until the next launch.
 */
export const BackgroundPermissionPromptScreen = () => {
  const navigation = useNavigation();
  const onDone = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);
  return <BackgroundPermissionView onDone={onDone} />;
};
