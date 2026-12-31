import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type NavigationState,
  type Theme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  Briefcase,
  CalendarCheck,
  Inbox,
  Send,
  Settings as SettingsIcon,
  type LucideIcon,
} from '@mobile/components/ui/icons';
import { useMemo } from 'react';
import { Button, EmptyState, ListSkeleton, Screen } from '@mobile/components/ui';
import { errorMessage } from '@mobile/api/client';
import { useMe } from '@mobile/features/account/api';
import { ThemeScreen } from '@mobile/features/appearance/ThemeScreen';
import { LoginScreen, SignupScreen } from '@mobile/features/auth/AuthScreen';
import { TodayScreen } from '@mobile/features/dashboard/TodayScreen';
import { ContactsScreen } from '@mobile/features/contacts/ContactsScreen';
import { AddToCampaignScreen } from '@mobile/features/jobs/AddToCampaignScreen';
import { SendEmailComposeScreen } from '@mobile/features/jobs/SendEmailComposeScreen';
import { SendEmailScreen } from '@mobile/features/jobs/SendEmailScreen';
import { DraftScreen } from '@mobile/features/jobs/DraftScreen';
import { ImportJobScreen } from '@mobile/features/jobs/ImportJobScreen';
import { JobDetailScreen } from '@mobile/features/jobs/JobDetailScreen';
import { JobsScreen } from '@mobile/features/jobs/JobsScreen';
import { CampaignScreen } from '@mobile/features/outreach/CampaignScreen';
import { CampaignsScreen } from '@mobile/features/outreach/CampaignsScreen';
import { ConversationScreen } from '@mobile/features/outreach/ConversationScreen';
import { EmailEditScreen } from '@mobile/features/outreach/EmailEditScreen';
import { OutboxScreen } from '@mobile/features/outreach/OutboxScreen';
import { ReviewScreen } from '@mobile/features/outreach/ReviewScreen';
import { TemplateScreen } from '@mobile/features/outreach/TemplateScreen';
import { TemplatesScreen } from '@mobile/features/outreach/TemplatesScreen';
import { AddResumeScreen } from '@mobile/features/resumes/AddResumeScreen';
import { BlockedCompaniesScreen } from '@mobile/features/settings/BlockedCompaniesScreen';
import { ChangePasswordScreen } from '@mobile/features/settings/ChangePasswordScreen';
import { EmailFindersScreen } from '@mobile/features/settings/EmailFindersScreen';
import { AboutScreen } from '@mobile/features/settings/about/AboutScreen';
import { JobSourcesScreen } from '@mobile/features/settings/JobSourcesScreen';
import { SettingsFormScreen } from '@mobile/features/settings/SettingsFormScreen';
import { SettingsScreen } from '@mobile/features/settings/SettingsScreen';
import { RuntimeLogsScreen } from '@mobile/features/settings/system/RuntimeLogsScreen';
import { SuppressionsScreen } from '@mobile/features/settings/SuppressionsScreen';
import { SetupScreen } from '@mobile/features/setup/SetupScreen';
import { tx } from '@mobile/i18n';
import type { AppStackParams, AuthStackParams, TabParams } from '@mobile/navigation/types';
import { useSession } from '@mobile/store/session';
import { fonts, useTheme } from '@mobile/theme';

/** Where the user was, so redrawing the app (for example after a language change) keeps them there. */
let lastState: NavigationState | undefined;

const AuthStack = createNativeStackNavigator<AuthStackParams>();
const AppStack = createNativeStackNavigator<AppStackParams>();
const Tab = createBottomTabNavigator<TabParams>();

const TAB_ICON: Record<keyof TabParams, LucideIcon> = {
  Jobs: Briefcase,
  Review: Inbox,
  Outbox: Send,
  Today: CalendarCheck,
  Settings: SettingsIcon,
};

function Tabs() {
  const { colors } = useTheme();
  return (
    <Tab.Navigator
      backBehavior="firstRoute"
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textDim,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border, minHeight: 64 },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12 },
        tabBarAllowFontScaling: false,
        tabBarIcon: ({ color, focused }) => {
          const Icon = TAB_ICON[route.name];
          return <Icon size={22} color={color} strokeWidth={focused ? 2.4 : 2} />;
        },
      })}
    >
      <Tab.Screen name="Jobs" component={JobsScreen} options={{ title: tx('nav.jobs') }} />
      <Tab.Screen name="Review" component={ReviewScreen} options={{ title: tx('nav.review') }} />
      <Tab.Screen name="Outbox" component={OutboxScreen} options={{ title: tx('nav.outbox') }} />
      <Tab.Screen name="Today" component={TodayScreen} options={{ title: tx('nav.today') }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: tx('nav.settings') }} />
    </Tab.Navigator>
  );
}

/** Screens above the tabs bring their own header (components/ui Header), so the native one stays hidden. */
function SignedIn() {
  const me = useMe();
  if (me.isPending)
    return (
      <Screen>
        <ListSkeleton />
      </Screen>
    );
  if (!me.data)
    return (
      <Screen>
        <EmptyState
          title={tx('common.somethingWrong')}
          body={errorMessage(me.error)}
          action={<Button label={tx('common.retry')} onPress={() => void me.refetch()} />}
        />
      </Screen>
    );
  if (!me.data.onboarding.complete) return <SetupScreen />;
  return (
    <AppStack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <AppStack.Screen name="Tabs" component={Tabs} />
      <AppStack.Screen name="JobDetail" component={JobDetailScreen} />
      <AppStack.Screen
        name="ImportJob"
        component={ImportJobScreen}
        options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
      />
      <AppStack.Screen name="Draft" component={DraftScreen} />
      <AppStack.Screen name="AddToCampaign" component={AddToCampaignScreen} />
      <AppStack.Screen name="SendEmail" component={SendEmailScreen} />
      <AppStack.Screen name="SendEmailCompose" component={SendEmailComposeScreen} />
      <AppStack.Screen name="EmailEdit" component={EmailEditScreen} />
      <AppStack.Screen name="Conversation" component={ConversationScreen} />
      <AppStack.Screen name="Campaigns" component={CampaignsScreen} />
      <AppStack.Screen name="Campaign" component={CampaignScreen} />
      <AppStack.Screen name="Templates" component={TemplatesScreen} />
      <AppStack.Screen name="Template" component={TemplateScreen} />
      <AppStack.Screen name="Contacts" component={ContactsScreen} />
      <AppStack.Screen name="SettingsForm" component={SettingsFormScreen} />
      <AppStack.Screen name="AddResume" component={AddResumeScreen} />
      <AppStack.Screen name="Suppressions" component={SuppressionsScreen} />
      <AppStack.Screen name="BlockedCompanies" component={BlockedCompaniesScreen} />
      <AppStack.Screen name="JobSources" component={JobSourcesScreen} />
      <AppStack.Screen name="EmailFinders" component={EmailFindersScreen} />
      <AppStack.Screen name="RuntimeLogs" component={RuntimeLogsScreen} />
      <AppStack.Screen name="Theme" component={ThemeScreen} />
      <AppStack.Screen name="About" component={AboutScreen} />
      <AppStack.Screen name="ChangePassword" component={ChangePasswordScreen} />
    </AppStack.Navigator>
  );
}

export function RootNavigator() {
  const { colors, dark } = useTheme();
  const signedIn = useSession(s => !!s.accessToken);
  const navTheme = useMemo<Theme>(() => {
    const baseTheme = dark ? DarkTheme : DefaultTheme;
    return {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.card,
        text: colors.text,
        border: colors.border,
      },
    };
  }, [colors, dark]);

  return (
    <NavigationContainer
      theme={navTheme}
      initialState={lastState}
      onStateChange={s => {
        lastState = s;
      }}
    >
      {signedIn ? (
        <SignedIn />
      ) : (
        // the two forms are almost the same page: they swap in place, a fade would dim all of it for a moment
        <AuthStack.Navigator screenOptions={{ headerShown: false, animation: 'none' }}>
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Signup" component={SignupScreen} />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
}
