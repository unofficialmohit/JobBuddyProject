import type { NativeBottomTabScreenProps } from '@bottom-tabs/react-navigation';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ConversationSource } from '@mobile/features/outreach/api';

export type SettingsFormKey = 'ai' | 'resume' | 'profile' | 'smtp' | 'sending' | 'keys';

export type AuthStackParams = { Login: undefined; Signup: undefined };

export type TabParams = {
  Jobs: undefined;
  Review: undefined;
  Outbox: undefined;
  Today: undefined;
  Settings: undefined;
};

/** Everything above the tabs once signed in and set up. */
export type AppStackParams = {
  Tabs: NavigatorScreenParams<TabParams>;
  JobDetail: { id: string };
  ImportJob: undefined;
  AddToCampaign: { jobId: string };
  SendEmail: { jobId: string };
  /** a saved contact, or a typed address */
  SendEmailCompose: { jobId: string; contactId?: string; to?: string };
  Draft: { jobId: string; contactId?: string };
  EmailEdit: { id: string };
  /** everything sent and received about one job */
  Conversation: ConversationSource;
  Campaigns: undefined;
  Campaign: { id?: string };
  Templates: undefined;
  Template: { id?: string };
  Contacts: undefined;
  SettingsForm: { form: SettingsFormKey };
  AddResume: undefined;
  Suppressions: undefined;
  BlockedCompanies: undefined;
  JobSources: undefined;
  EmailFinders: undefined;
  RuntimeLogs: { runtime: 'node' | 'python' };
  ChangePassword: undefined;
  Theme: undefined;
  About: undefined;
};

export type AppScreen<K extends keyof AppStackParams> = NativeStackScreenProps<AppStackParams, K>;
export type TabScreen<K extends keyof TabParams> = CompositeScreenProps<
  NativeBottomTabScreenProps<TabParams, K>,
  NativeStackScreenProps<AppStackParams>
>;
export type AuthScreen<K extends keyof AuthStackParams> = NativeStackScreenProps<AuthStackParams, K>;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends AppStackParams {}
  }
}
