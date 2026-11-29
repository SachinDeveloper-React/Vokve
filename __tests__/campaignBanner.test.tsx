/**
 * The operator's campaign banner (RULES M13): drawn only where the server
 * put one for this member, every word the server's, the coupon shown, the
 * button opening the campaign's link, and closed for good from its X.
 *
 * @format
 */

import React from 'react';
import { Text as RNText } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { textOf } from './helpers/text';
import { CampaignBanner } from '../src/components/campaign/CampaignBanner';
import { ToastProvider } from '../src/components/feedback/Toast';
import { ThemeProvider } from '../src/theme';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('../src/services/api/endpoints', () => ({
  ...jest.requireActual('../src/services/api/endpoints'),
  contentApi: {
    campaignBanners: jest.fn(),
    campaignBannerAction: jest.fn(async () => ({ ok: true })),
  },
}));

const { contentApi } = jest.requireMock('../src/services/api/endpoints') as {
  contentApi: { campaignBanners: jest.Mock; campaignBannerAction: jest.Mock };
};

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

const shopBanner = {
  id: 'cdl_1',
  placement: 'shop',
  title: 'Hi Asha, 10% off',
  message: 'Use SHOP10 on anything in the shop.',
  ctaLabel: 'Shop now',
  link: 'shop',
  accent: 'gold',
  emoji: '🛍️',
  coupon: { code: 'SHOP10', title: '10% off your next reward' },
};

const render = async (placement: 'home' | 'shop' | 'nutrition') => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <ToastProvider>
            <CampaignBanner placement={placement} />
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  // The read resolves after the first paint.
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });
  return tree;
};

const byTestId = (tree: ReactTestRenderer.ReactTestRenderer, id: string) =>
  tree.root.findAll(node => node.props.testID === id && typeof node.props.onPress === 'function')[0];

beforeEach(() => {
  mockNavigate.mockClear();
  contentApi.campaignBannerAction.mockClear();
});

describe('CampaignBanner', () => {
  test("draws the server's words and coupon where it was placed, and opens its link", async () => {
    contentApi.campaignBanners.mockResolvedValue({ banners: [shopBanner] });
    const tree = await render('shop');
    const text = textOf(tree, RNText);
    expect(text).toContain('Hi Asha, 10% off');
    expect(text).toContain('Use SHOP10 on anything in the shop.');
    expect(text).toContain('SHOP10');
    expect(text).toContain('Shop now');

    await ReactTestRenderer.act(async () => {
      byTestId(tree, 'campaign-banner-shop').props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith('Main', { screen: 'Shop' });
    expect(contentApi.campaignBannerAction).toHaveBeenCalledWith('cdl_1', 'tap');
  });

  test('draws nothing on a screen the banner is not for', async () => {
    contentApi.campaignBanners.mockResolvedValue({ banners: [shopBanner] });
    const tree = await render('home');
    expect(textOf(tree, RNText)).not.toContain('Hi Asha, 10% off');
    expect(byTestId(tree, 'campaign-banner-home')).toBeUndefined();
  });

  test('closes from its X, and tells the server so it never comes back', async () => {
    contentApi.campaignBanners.mockResolvedValue({ banners: [{ ...shopBanner, id: 'cdl_2', placement: 'nutrition', link: 'nutrition' }] });
    const tree = await render('nutrition');
    expect(textOf(tree, RNText)).toContain('Hi Asha, 10% off');

    await ReactTestRenderer.act(async () => {
      byTestId(tree, 'campaign-banner-nutrition-close').props.onPress();
    });
    expect(contentApi.campaignBannerAction).toHaveBeenCalledWith('cdl_2', 'dismiss');
    expect(textOf(tree, RNText)).not.toContain('Hi Asha, 10% off');
  });
});
