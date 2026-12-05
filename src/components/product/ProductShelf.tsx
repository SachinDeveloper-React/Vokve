import React, { memo } from 'react';
import type { ShopItem } from '../../types/models';
import { HomeShelf } from '../home/HomeShelf';
import { ShopItemCard } from '../shop/ShopItemCard';

interface Props {
  /** The server's heading for this shelf (RULES R21). */
  title: string;
  items: ShopItem[];
  onPressItem: (item: ShopItem) => void;
}

/**
 * One of the product page's shelves — similar, bought with it, picked for
 * you, recently viewed — as the shop's own cards in a sideways row. Not
 * drawn at all when the server sends it empty: a heading over nothing is
 * a promise the page does not keep.
 */
export const ProductShelf = memo(({ title, items, onPressItem }: Props) => {
  if (items.length === 0) return null;
  return (
    <HomeShelf title={title}>
      {items.map(item => (
        <ShopItemCard key={item.id} item={item} onPress={onPressItem} />
      ))}
    </HomeShelf>
  );
});

ProductShelf.displayName = 'ProductShelf';
