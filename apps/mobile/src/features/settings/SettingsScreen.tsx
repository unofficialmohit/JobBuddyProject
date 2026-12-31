import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useScrollToTop } from '@react-navigation/native';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import {
  Ban,
  Bot,
  Building2,
  FileText,
  Info,
  KeyRound,
  LockKeyhole,
  Mail,
  Megaphone,
  NotebookText,
  MailSearch,
  Palette,
  Radar,
  SlidersHorizontal,
  UserRound,
  Users,
} from '@mobile/components/ui/icons';
import { askFirst, Button, Header, Later, Screen, Section, Text } from '@mobile/components/ui';
import { logout, useMe, useSettings } from '@mobile/features/account/api';
import { AppearanceButtons } from '@mobile/features/appearance/AppearanceButtons';
import { useAppInfo } from '@mobile/features/settings/about/useAppInfo';
import { BackgroundRow } from '@mobile/features/settings/parts/BackgroundRow';
import { NavRow } from '@mobile/features/settings/parts/NavRow';
import { SystemSection } from '@mobile/features/settings/system/SystemSection';
import { tx } from '@mobile/i18n';
import type { SettingsFormKey, TabScreen } from '@mobile/navigation/types';
import { usePreferences } from '@mobile/store/preferences';
import { spacing } from '@mobile/theme';

export function SettingsScreen({ navigation }: TabScreen<'Settings'>) {
  const { data } = useMe();
  const ai = useSettings().data?.ai;
  const color = usePreferences(s => s.color);
  const { data: info } = useAppInfo();
  const page = useRef<KeyboardAwareScrollViewRef>(null);
  useScrollToTop(page);
  const form = (key: SettingsFormKey) => () => navigation.navigate('SettingsForm', { form: key });

  const confirmLogout = () =>
    askFirst({
      title: tx('settingsScreen.logoutTitle'),
      body: tx('settingsScreen.logoutBody'),
      keep: tx('settingsScreen.keep'),
      answers: [{ label: tx('auth.logout'), danger: true, onPress: () => void logout() }],
    });

  return (
    <Screen scrollRef={page} header={<Header title={tx('settingsScreen.title')} right={<AppearanceButtons />} />}>
      {data ? (
        <Text variant="small" color="textDim" numberOfLines={1}>
          {tx('settingsScreen.signedIn')} {data.user.email}
        </Text>
      ) : null}
      <Section quiet title={tx('settingsScreen.sectionAccount')}>
        <NavRow icon={UserRound} title={tx('settingsScreen.profileRow')} onPress={form('profile')} />
        <NavRow icon={FileText} title={tx('settingsScreen.resumeRow')} onPress={form('resume')} />
        <NavRow icon={Mail} title={tx('settingsScreen.smtpRow')} onPress={form('smtp')} />
        <NavRow icon={SlidersHorizontal} title={tx('settingsScreen.sendingRow')} onPress={form('sending')} />
        <BackgroundRow />
        <NavRow
          icon={Bot}
          title={tx('settingsScreen.aiRow')}
          state={ai?.enabled ? { text: tx(`ai.providers.${ai.provider}`) } : undefined}
          onPress={form('ai')}
        />
        <NavRow icon={KeyRound} title={tx('settingsScreen.keysRow')} onPress={form('keys')} />
        <NavRow
          icon={LockKeyhole}
          title={tx('changePassword.title')}
          onPress={() => navigation.navigate('ChangePassword')}
        />
      </Section>
      <Later>
        <Section quiet title={tx('settingsScreen.sectionOutreach')}>
          <NavRow
            icon={Megaphone}
            title={tx('settingsScreen.campaigns')}
            onPress={() => navigation.navigate('Campaigns')}
          />
          <NavRow
            icon={NotebookText}
            title={tx('settingsScreen.templates')}
            onPress={() => navigation.navigate('Templates')}
          />
        </Section>
        <Section quiet title={tx('settingsScreen.sectionPeople')}>
          <NavRow icon={Users} title={tx('settingsScreen.contacts')} onPress={() => navigation.navigate('Contacts')} />
          <NavRow icon={Radar} title={tx('jobSources.title')} onPress={() => navigation.navigate('JobSources')} />
          <NavRow icon={MailSearch} title={tx('finders.title')} onPress={() => navigation.navigate('EmailFinders')} />
          <NavRow
            icon={Building2}
            title={tx('companies.title')}
            onPress={() => navigation.navigate('BlockedCompanies')}
          />
          <NavRow
            icon={Ban}
            title={tx('settingsScreen.suppressions')}
            onPress={() => navigation.navigate('Suppressions')}
          />
        </Section>
        <SystemSection />
        <View style={styles.app}>
          <NavRow
            icon={Palette}
            title={tx('settingsScreen.theme')}
            state={{ text: tx(`themeScreen.colors.${color}`) }}
            onPress={() => navigation.navigate('Theme')}
          />
          <NavRow
            icon={Info}
            title={tx('about.title')}
            state={info ? { text: info.version } : undefined}
            onPress={() => navigation.navigate('About')}
          />
        </View>
        <Button variant="danger" edge="left" label={tx('auth.logout')} onPress={confirmLogout} style={styles.logout} />
      </Later>
    </Screen>
  );
}

const styles = StyleSheet.create({
  app: { marginTop: spacing.xl },
  logout: { marginTop: spacing.md },
});
