/**
 * The shop's listing card draws the item's cover photo — the one its page
 * opens on — and falls back to the emoji only when there is none.
 *
 * Found 2026-11-29: products imported with photos showed them on their own
 * page but every shelf, the search, the category grid and the wishlist
 * still drew the emoji, because the card never read `images`.
 *
 * @format
 */

import React from 'react';
import { Image, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { ShopItemCard } from '../src/components/shop/ShopItemCard';
import { shopItems } from '../src/constants/seedData';
import { ThemeProvider } from '../src/theme';
import type { ShopItem } from '../src/types/models';
import { textOf } from './helpers/text';

// The card's two buttons reach for navigation, the basket and the wishlist;
// none of that is what is checked here.
jest.mock('../src/components/shop/useAddToCart', () => ({
  useAddToCart: () => jest.fn(),
}));
jest.mock('../src/components/shop/WishlistButton', () => ({
  WishlistButton: () => null,
}));

const COVER = 'https://cdn.vokve.test/shop/2026-11-29/cover.jpg';
const base = shopItems[0];

const render = async (item: ShopItem, fill = false) => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <ShopItemCard item={item} onPress={jest.fn()} fill={fill} />
      </ThemeProvider>,
    );
  });
  return tree;
};

test('a card for an item with photos draws the cover, in the row and in a grid column', async () => {
  const item = {
    ...base,
    images: [COVER, 'https://cdn.vokve.test/shop/2.jpg'],
  };
  for (const fill of [false, true]) {
    const tree = await render(item, fill);
    const images = tree.root.findAllByType(Image);
    expect(images).toHaveLength(1);
    expect(images[0].props.source).toEqual({ uri: COVER });
  }
});

test('a card for an item without photos keeps its emoji', async () => {
  const tree = await render({ ...base, images: [] });
  expect(tree.root.findAllByType(Image)).toHaveLength(0);
  expect(textOf(tree, Text)).toContain(base.emoji);
});

test('the whole card opens the item — name, stars and price too, not only the photo (D-130)', async () => {
  const onPress = jest.fn();
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(
      <ThemeProvider>
        <ShopItemCard item={base} onPress={onPress} />
      </ThemeProvider>,
    );
  });
  const opener = tree.root
    .findAll(
      n =>
        n.props?.accessibilityLabel === `${base.title}, view details` &&
        typeof n.props.onPress === 'function',
    )
    .at(0);
  if (!opener) throw new Error('No opener');
  // The name is inside what opens the item.
  expect(textOf({ root: opener } as never, Text)).toContain(base.title);
  await ReactTestRenderer.act(() => opener.props.onPress());
  expect(onPress).toHaveBeenCalledWith(base);
});
