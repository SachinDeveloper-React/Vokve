/**
 * The price breakdown in coins (D-130): the list price and what is off it
 * are rows of their own, from the server's `inCoins.mrp`, and the saving
 * is said under the total — as a rupee order has always shown it.
 *
 * @format
 */

import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { PriceBreakdown } from '../src/components/shop/PriceBreakdown';
import { ThemeProvider } from '../src/theme';
import { textOf } from './helpers/text';

const figures = {
  currency: 'INR',
  discount: 0,
  subtotal: 79900,
  shipping: 0,
  coinsApplied: 0,
  coinsValue: 0,
  payable: 0,
};

const render = async (element: React.ReactElement) => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(<ThemeProvider>{element}</ThemeProvider>);
  });
  return textOf(tree, Text);
};

test('a discounted coins order shows the MRP, the discount and the saving', async () => {
  const text = await render(
    <PriceBreakdown
      figures={{
        ...figures,
        coupon: { code: 'WALK10', discount: 0 },
        inCoins: {
          mrp: 4796,
          goods: 3196,
          discount: 100,
          shipping: 0,
          total: 3096,
        },
      }}
      showSaving
    />,
  );
  expect(text).toContain('Price (MRP)');
  expect(text).toContain('4,796 coins');
  expect(text).toContain('− 1,600 coins');
  expect(text).toContain('Free');
  expect(text).toContain('3,096 coins');
  // The list price and the coupon together.
  expect(text).toContain('You save 1,700 coins on this order');
});

test('with nothing off the list price, or from a server that does not say, there are no MRP rows', async () => {
  for (const mrp of [3196, 0]) {
    const text = await render(
      <PriceBreakdown
        figures={{
          ...figures,
          inCoins: {
            mrp,
            goods: 3196,
            discount: 0,
            shipping: 196,
            total: 3392,
          },
        }}
        showSaving
      />,
    );
    expect(text).not.toContain('Price (MRP)');
    expect(text).not.toContain('You save');
    expect(text).toContain('196 coins');
  }
});
