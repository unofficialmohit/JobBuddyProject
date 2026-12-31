import { useRef } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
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
  LogOut,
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
import { Button, Group, Header, Later, Screen, Section, Text } from '@mobile/components/ui';
import { logout, useMe } from '@mobile/features/account/api';
import { AppearanceButtons } from '@mobile/features/appearance/AppearanceButtons';
import { BackgroundRow } from '@mobile/features/settings/parts/BackgroundRow';
import { NavRow } from '@mobile/features/settings/parts/NavRow';
import { SystemSection } from '@mobile/features/settings/system/SystemSection';
import { tx } from '@mobile/i18n';
import type { SettingsFormKey, TabScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

export function SettingsScreen({ navigation }: TabScreen<'Settings'>) {
  const { data } = useMe();
  const page = useRef<KeyboardAwareScrollViewRef>(null);
  useScrollToTop(page);
  const form = (key: SettingsFormKey) => () => navigation.navigate('SettingsForm', { form: key });

  const confirmLogout = () =>
    Alert.alert(tx('settingsScreen.logoutTitle'), tx('settingsScreen.logoutBody'), [
      { text: tx('settingsScreen.keep'), style: 'cancel' },
      { text: tx('auth.logout'), style: 'destructive', onPress: () => void logout() },
    ]);

  return (
    <Screen scrollRef={page} header={<Header title={tx('settingsScreen.title')} right={<AppearanceButtons />} />}>
      {data ? (
        <Text variant="small" color="textDim" numberOfLines={1}>
          {tx('settingsScreen.signedIn')} {data.user.email}
        </Text>
      ) : null}
      <Section title={tx('settingsScreen.sectionAccount')}>
        <Group>
          <NavRow icon={UserRound} title={tx('settingsScreen.profileRow')} onPress={form('profile')} />
          <NavRow icon={FileText} title={tx('settingsScreen.resumeRow')} onPress={form('resume')} />
          <NavRow icon={Mail} title={tx('settingsScreen.smtpRow')} onPress={form('smtp')} />
          <NavRow icon={SlidersHorizontal} title={tx('settingsScreen.sendingRow')} onPress={form('sending')} />
          <BackgroundRow />
          <NavRow icon={Bot} title={tx('settingsScreen.aiRow')} onPress={form('ai')} />
          <NavRow icon={KeyRound} title={tx('settingsScreen.keysRow')} onPress={form('keys')} />
          <NavRow
            icon={LockKeyhole}
            title={tx('changePassword.title')}
            onPress={() => navigation.navigate('ChangePassword')}
          />
        </Group>
      </Section>
      <Later>
        <Section title={tx('settingsScreen.sectionOutreach')}>
          <Group>
            <NavRow
              icon={Megaphone}
              title={tx('settingsScreen.campaigns')}
              hint={tx('settingsScreen.campaignsHint')}
              onPress={() => navigation.navigate('Campaigns')}
            />
            <NavRow
              icon={NotebookText}
              title={tx('settingsScreen.templates')}
              hint={tx('settingsScreen.templatesHint')}
              onPress={() => navigation.navigate('Templates')}
            />
          </Group>
        </Section>
        <Section title={tx('settingsScreen.sectionPeople')}>
          <Group>
            <NavRow
              icon={Users}
              title={tx('settingsScreen.contacts')}
              hint={tx('settingsScreen.contactsHint')}
              onPress={() => navigation.navigate('Contacts')}
            />
            <NavRow
              icon={Radar}
              title={tx('jobSources.title')}
              hint={tx('jobSources.rowHint')}
              onPress={() => navigation.navigate('JobSources')}
            />
            <NavRow
              icon={MailSearch}
              title={tx('finders.title')}
              hint={tx('finders.rowHint')}
              onPress={() => navigation.navigate('EmailFinders')}
            />
            <NavRow
              icon={Building2}
              title={tx('companies.title')}
              hint={tx('companies.intro')}
              onPress={() => navigation.navigate('BlockedCompanies')}
            />
            <NavRow
              icon={Ban}
              title={tx('settingsScreen.suppressions')}
              hint={tx('settingsScreen.suppressionsHint')}
              onPress={() => navigation.navigate('Suppressions')}
            />
          </Group>
        </Section>
        <SystemSection />
        <View style={styles.about}>
          <Group>
            <NavRow
              icon={Palette}
              title={tx('settingsScreen.theme')}
              hint={tx('themeScreen.rowHint')}
              onPress={() => navigation.navigate('Theme')}
            />
            <NavRow
              icon={Info}
              title={tx('about.title')}
              hint={tx('about.rowHint')}
              onPress={() => navigation.navigate('About')}
            />
          </Group>
        </View>
        <View style={styles.logout}>
          <Button variant="outline" icon={LogOut} label={tx('auth.logout')} onPress={confirmLogout} block />
        </View>
      </Later>
    </Screen>
  );
}

const styles = StyleSheet.create({
  about: { marginTop: spacing.md },
  logout: { marginTop: spacing.xl },
});
