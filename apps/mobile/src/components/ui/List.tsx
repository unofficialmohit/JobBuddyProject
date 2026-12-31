import type { Ref } from 'react';
import { StyleSheet, View, type FlatList, type FlatListProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { ScrollEdge, useScrollEdge } from '@mobile/components/ui/ScrollEdge';
import { spacing } from '@mobile/theme';
import { leave, reflow } from '@mobile/theme/motion';

type Props<T> = Omit<FlatListProps<T>, 'onScroll' | 'CellRendererComponent' | 'renderItem'> & {
  ref?: Ref<FlatList<T>>;
  renderItem: NonNullable<FlatListProps<T>['renderItem']>;
  /**
   * What a removed row does. still: nothing (the default); close: the others close the gap; fade: it also fades out
   * while they do. Rows never animate in, so scrolling and searching stay calm.
   */
  rows?: 'still' | 'close' | 'fade';
};

/** Every long list that fills a screen. */
export function List<T>({ rows = 'still', renderItem, ref, ...list }: Props<T>) {
  const { offset, onScroll } = useScrollEdge();
  return (
    <View style={styles.fill}>
      <Animated.FlatList<T>
        ref={ref as Ref<FlatList>}
        {...list}
        onScroll={onScroll}
        itemLayoutAnimation={rows === 'still' ? undefined : reflow}
        skipEnteringExitingAnimations
        renderItem={
          rows === 'fade' ? info => <Animated.View exiting={leave}>{renderItem(info)}</Animated.View> : renderItem
        }
      />
      <ScrollEdge offset={offset} />
    </View>
  );
}

/** The space between the cards of a list. One component for all: made inside a screen, every redraw would rebuild it. */
export const RowGap = () => <View style={styles.gap} />;

const styles = StyleSheet.create({ fill: { flex: 1 }, gap: { height: spacing.xs } });
