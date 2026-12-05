import { useCallback, useEffect, useRef, useState } from 'react';
import { shopApi } from '../services/api/endpoints';
import { toApiError } from '../services/api/errors';
import type {
  ProductPageSection,
  ProductRelated,
  ShopQuestion,
} from '../types/models';

/**
 * The parts of a product page in the order the server ships them, drawn
 * until the server's own answer arrives — and in its place if that read
 * fails, so the page is never only a photo and a price.
 */
export const DEFAULT_PRODUCT_SECTIONS: readonly ProductPageSection[] = [
  { id: 'offers', title: null },
  { id: 'delivery', title: 'Delivery details' },
  { id: 'details', title: 'Product highlights' },
  { id: 'priceDetails', title: 'Price details' },
  { id: 'similar', title: 'Similar products' },
  { id: 'ads', title: null },
  { id: 'reviews', title: 'Ratings & reviews' },
  { id: 'questions', title: 'Questions & answers' },
  { id: 'promotions', title: null },
  { id: 'moreForYou', title: 'More products for you' },
  { id: 'recommended', title: 'Recommended for you' },
  { id: 'recentlyViewed', title: 'Recently viewed' },
];

export interface ProductRelatedRead {
  related: ProductRelated | null;
  /**
   * The parts to draw, in order. The details are never left off: a panel
   * that switched them off moved them to the top instead, since the
   * colours, sizes and what the thing is made of are not optional.
   */
  sections: readonly ProductPageSection[];
  isLoading: boolean;
}

/**
 * Everything under the item on its page (RULES R21): layout, banners and
 * the four shelves. Read fresh each time the page opens — the read is
 * also the open, which is what "Recently viewed" is made of — and never
 * kept on disk: a shelf of products from last week is worse than none.
 */
export function useProductRelated(itemId: string): ProductRelatedRead {
  const [related, setRelated] = useState<ProductRelated | null>(null);
  const [isLoading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setRelated(null);
    shopApi
      .related(itemId)
      .then(result => {
        if (!cancelled) setRelated(result);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  const shipped = related?.sections ?? DEFAULT_PRODUCT_SECTIONS;
  const sections = shipped.some(section => section.id === 'details')
    ? shipped
    : [{ id: 'details' as const, title: null }, ...shipped];

  return { related, sections, isLoading };
}

export const QUESTIONS_PAGE_SIZE = 10;

export interface ProductQuestions {
  questions: ShopQuestion[];
  /** Answered questions on the product — what "See all" counts. */
  total: number;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  loadMore: () => void;
  refresh: () => void;
  /** Takes the reader's own question down, and off the list at once. */
  remove: (questionId: string) => Promise<void>;
}

/**
 * Questions about a product (RULES R22), paged — answered ones for
 * everybody, and the reader's own still waiting on the first page. The
 * same shape as the reviews hook, for the same reasons: a late answer for
 * another product is dropped, a failed page waits for a retry.
 */
export function useProductQuestions(
  itemId: string,
  limit = QUESTIONS_PAGE_SIZE,
): ProductQuestions {
  const [questions, setQuestions] = useState<ShopQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [isLoadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const id = (requestId.current += 1);
      const isFirst = cursor === null;
      if (isFirst) setLoading(true);
      else setLoadingMore(true);
      try {
        const page = await shopApi.questions(itemId, {
          cursor: cursor ?? undefined,
          limit,
        });
        if (id !== requestId.current) return;
        setQuestions(current =>
          isFirst ? page.data : [...current, ...page.data],
        );
        setTotal(page.total);
        setNextCursor(page.nextCursor);
        setError(null);
      } catch (caught) {
        if (id !== requestId.current) return;
        setError(toApiError(caught).message);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [itemId, limit],
  );

  useEffect(() => {
    setQuestions([]);
    setNextCursor(null);
    fetchPage(null);
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    if (nextCursor === null || error !== null || isLoading || isLoadingMore)
      return;
    fetchPage(nextCursor);
  }, [error, fetchPage, isLoading, isLoadingMore, nextCursor]);

  const refresh = useCallback(() => {
    fetchPage(null);
  }, [fetchPage]);

  const remove = useCallback(
    async (questionId: string) => {
      await shopApi.deleteQuestion(itemId, questionId);
      const gone = questions.find(row => row.id === questionId);
      if (gone?.status === 'answered')
        setTotal(count => Math.max(0, count - 1));
      setQuestions(current => current.filter(row => row.id !== questionId));
    },
    [itemId, questions],
  );

  return {
    questions,
    total,
    isLoading,
    isLoadingMore,
    error,
    hasMore: nextCursor !== null,
    loadMore,
    refresh,
    remove,
  };
}
