/**
 * D-144: reporting and blocking another member, from wherever they are
 * shown — a place on a board, a product question — and unblocking them
 * from Privacy & data (App Review guideline 1.2). The review card's Block
 * is covered with the rest of the review list in `checkoutFlow`.
 */
import React from 'react';
import { Text as RNText } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { textOf } from './helpers/text';
import { ToastProvider } from '../src/components/feedback/Toast';
import { LeaderboardEntryRow } from '../src/components/leaderboard/LeaderboardEntryRow';
import { QuestionCard } from '../src/components/product/QuestionCard';
import { useMemberSafety } from '../src/components/safety/useMemberSafety';
import { BlockedMembersScreen } from '../src/screens/main/BlockedMembersScreen';
import { ThemeProvider } from '../src/theme';
import type { LeaderboardEntry, ShopQuestion } from '../src/types/models';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: () => true,
    addListener: jest.fn(() => jest.fn()),
  }),
}));

jest.mock('../src/services/api/endpoints', () => ({
  accountApi: {
    block: jest.fn(),
    blocks: jest.fn(),
    unblock: jest.fn(),
    reportMember: jest.fn(),
  },
}));

const { accountApi } = jest.requireMock('../src/services/api/endpoints') as {
  accountApi: {
    block: jest.Mock;
    blocks: jest.Mock;
    unblock: jest.Mock;
    reportMember: jest.Mock;
  };
};

const metrics = {
  frame: { x: 0, y: 0, width: 400, height: 800 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

let mounted: ReactTestRenderer.ReactTestRenderer | null = null;

afterEach(async () => {
  const tree = mounted;
  mounted = null;
  if (tree) {
    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  }
  jest.clearAllMocks();
});

const settle = () =>
  ReactTestRenderer.act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

const render = async (screen: React.ReactElement) => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <ToastProvider>{screen}</ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await Promise.resolve();
  });
  mounted = tree;
  await settle();
  return tree;
};

const allText = (tree: ReactTestRenderer.ReactTestRenderer) =>
  textOf(tree, RNText);

const pressables = (tree: ReactTestRenderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    n =>
      n.props?.accessibilityLabel === label &&
      typeof n.props.onPress === 'function',
  );

/** The last pressable with that label — a sheet's action sits after the row that opened it. */
const press = async (
  tree: ReactTestRenderer.ReactTestRenderer,
  label: string,
) => {
  const node = pressables(tree, label).at(-1);
  if (!node) throw new Error(`No pressable labelled "${label}"`);
  await ReactTestRenderer.act(async () => {
    node.props.onPress();
  });
  await settle();
};

const entry = (over: Partial<LeaderboardEntry>): LeaderboardEntry => ({
  id: 'usr_rival',
  name: 'Fast W.',
  location: 'India',
  rank: 1,
  coins: 100,
  perk: '',
  avatarUrl: null,
  isCurrentUser: false,
  score: 900,
  ...over,
});

const ROW_LABEL = 'Rank 1, Fast W., India, 900 points, 100 coins';

const Board = ({
  entries,
  onBlocked,
}: {
  entries: LeaderboardEntry[];
  onBlocked?: () => void;
}) => {
  const safety = useMemberSafety({ onBlocked });
  return (
    <>
      {entries.map(row => (
        <LeaderboardEntryRow
          key={row.id}
          entry={row}
          onPress={picked =>
            safety.open({
              kind: 'member',
              id: picked.id,
              name: picked.name,
              where: 'leaderboard',
            })
          }
        />
      ))}
      {safety.element}
    </>
  );
};

describe('a place on the leaderboard (D-144)', () => {
  test('somebody else’s row offers Report and Block; a report goes to the team with a reason', async () => {
    accountApi.reportMember.mockResolvedValue({ ok: true });
    const tree = await render(<Board entries={[entry({})]} />);

    await press(tree, ROW_LABEL);
    expect(allText(tree)).toContain('Report name or photo');
    expect(allText(tree)).toContain('Block Fast W.');

    await press(tree, 'Report name or photo');
    expect(allText(tree)).toContain('Report Fast W.');
    await press(tree, 'Rude or offensive name or photo');

    expect(accountApi.reportMember).toHaveBeenCalledWith({
      kind: 'member',
      id: 'usr_rival',
      reason: 'offensive',
      where: 'leaderboard',
    });
    expect(accountApi.block).not.toHaveBeenCalled();
    expect(allText(tree)).toContain('Thanks for telling us');
  });

  test('Block asks first, then blocks and lets the screen read the board again', async () => {
    accountApi.block.mockResolvedValue({
      id: 'blk_1',
      name: 'Fast W.',
      avatarUrl: null,
      blockedAt: '2026-12-14T10:00:00.000Z',
    });
    const onBlocked = jest.fn();
    const tree = await render(
      <Board entries={[entry({})]} onBlocked={onBlocked} />,
    );

    await press(tree, ROW_LABEL);
    await press(tree, 'Block Fast W.');
    expect(allText(tree)).toContain('Block Fast W.?');
    expect(accountApi.block).not.toHaveBeenCalled();

    await press(tree, 'Block Fast W.');
    expect(accountApi.block).toHaveBeenCalledWith({
      kind: 'member',
      id: 'usr_rival',
    });
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(allText(tree)).toContain('Fast W. is blocked');
  });

  test('the reader’s own row, and one already blocked, open nothing', async () => {
    const tree = await render(
      <Board
        entries={[
          entry({ id: 'usr_me', isCurrentUser: true }),
          entry({ id: 'usr_gone', name: 'Blocked member', blocked: true }),
        ]}
      />,
    );
    expect(
      tree.root.findAll(
        n =>
          typeof n.props?.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.startsWith('Rank 1') &&
          typeof n.props.onPress === 'function',
      ),
    ).toHaveLength(0);
  });
});

const question = (over: Partial<ShopQuestion>): ShopQuestion => ({
  id: 'qst_1',
  itemId: 'tee',
  question: 'Is this pure cotton?',
  authorName: 'Ravi',
  askedAt: '2026-12-01T10:00:00.000Z',
  answer: 'Yes.',
  answeredBy: 'VOKVE team',
  answeredAt: '2026-12-02T10:00:00.000Z',
  status: 'answered',
  mine: false,
  ...over,
});

describe('a product question (D-144)', () => {
  test('another member’s question carries the menu; the reader’s own and the team’s do not', async () => {
    const onMore = jest.fn();
    const tree = await render(
      <>
        <QuestionCard question={question({})} onMore={onMore} />
        <QuestionCard
          question={question({ id: 'qst_2', authorName: 'Asha', mine: true })}
          onMore={onMore}
        />
        <QuestionCard
          question={question({
            id: 'qst_3',
            authorName: 'VOKVE team',
            byMember: false,
          })}
          onMore={onMore}
        />
      </>,
    );
    expect(pressables(tree, 'Report or block Ravi').length).toBeGreaterThan(0);
    expect(pressables(tree, 'Report or block Asha')).toHaveLength(0);
    expect(pressables(tree, 'Report or block VOKVE team')).toHaveLength(0);

    await press(tree, 'Report or block Ravi');
    expect(onMore).toHaveBeenCalledWith(expect.objectContaining({ id: 'qst_1' }));
  });
});

describe('Blocked members (D-144)', () => {
  test('lists who is blocked, and Unblock takes them off', async () => {
    accountApi.blocks.mockResolvedValue([
      {
        id: 'blk_1',
        name: 'Fast W.',
        avatarUrl: null,
        blockedAt: '2026-12-14T10:00:00.000Z',
      },
    ]);
    accountApi.unblock.mockResolvedValue({ ok: true });
    const tree = await render(<BlockedMembersScreen />);
    expect(allText(tree)).toContain('Fast W.');

    accountApi.blocks.mockResolvedValue([]);
    const unblock = tree.root
      .findAll(
        n => n.props?.label === 'Unblock' && typeof n.props.onPress === 'function',
      )
      .at(-1)!;
    await ReactTestRenderer.act(async () => {
      unblock.props.onPress();
    });
    await settle();

    expect(accountApi.unblock).toHaveBeenCalledWith('blk_1');
    expect(allText(tree)).toContain('Fast W. is unblocked');
    expect(allText(tree)).toContain("You haven't blocked anyone");
  });
});
