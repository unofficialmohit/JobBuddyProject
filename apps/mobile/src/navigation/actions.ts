import { CommonActions, StackActions, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { AppStackParams, TabParams } from '@mobile/navigation/types';

type Nav = Pick<NavigationProp<ParamListBase>, 'dispatch' | 'canGoBack' | 'goBack'>;

/**
 * Open a bottom tab as a fresh start: every screen pushed above the tabs is dropped and the tab
 * shows its first page. Using navigate here would push a second copy of the tabs on top.
 */
export function goToTab(navigation: Nav, tab: keyof TabParams) {
  navigation.dispatch(
    CommonActions.reset({ index: 0, routes: [{ name: 'Tabs', state: { index: 0, routes: [{ name: tab }] } }] }),
  );
}

/** Leave the current screen: back if there is somewhere to go back to, otherwise to the Jobs tab. */
export function leave(navigation: Nav) {
  if (navigation.canGoBack()) navigation.goBack();
  else goToTab(navigation, 'Jobs');
}

/** Open a job or its emails. The two link to each other: when the page asked for is the one below, this goes back to it. */
export function openOrBack<K extends 'JobDetail' | 'Conversation'>(
  navigation: Nav & Pick<NavigationProp<ParamListBase>, 'getState'>,
  name: K,
  params: AppStackParams[K],
) {
  const { routes, index } = navigation.getState();
  const below = routes[index - 1];
  if (below?.name === name && JSON.stringify(below.params) === JSON.stringify(params)) navigation.goBack();
  else navigation.dispatch(StackActions.push(name, params));
}
