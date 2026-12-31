import { useContext, type Ref } from 'react';
import { StyleSheet, View, type FlatList, type FlatListProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { BottomSpace } from '@mobile/components/ui/BottomSpace';
import { ScrollEdge, useScrollEdge } from '@mobile/components/ui/ScrollEdge';
import { Text } from '@mobile/components/ui/Text';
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
export function List<T>({ rows = 'still', renderItem, ref, contentContainerStyle, ...list }: Props<T>) {
  const { offset, onScroll } = useScrollEdge();
  const below = useContext(BottomSpace);
  return (
    <View style={styles.fill}>
      <Animated.FlatList<T>
        ref={ref as Ref<FlatList>}
        {...list}
        contentContainerStyle={[
          styles.room,
          contentContainerStyle,
          below ? { paddingBottom: below + spacing.md } : null,
        ]}
        scrollIndicatorInsets={{ bottom: below }}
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

/** What there is to know about a list, under its last row: it helps the first time and is out of the way after that. */
export const ListNote = ({ children }: { children: string }) => (
  <Text variant="caption" color="textDim" style={styles.note}>
    {children}
  </Text>
);

const styles = StyleSheet.create({
  // A list cuts off what sticks out of it. It starts a little higher, with as much room inside: the ring around a search
  // box at its top stays whole, and nothing on the page moves.
  fill: { flex: 1, marginTop: -spacing.xxs },
  room: { paddingTop: spacing.xxs },
  note: { paddingTop: spacing.md },
});
