import { useQuery } from '@tanstack/react-query';
import { qk } from '@mobile/api/keys';
import { appInfo } from '@mobile/features/settings/about/native';

/** This build of the app; it cannot change while the app runs. */
export const useAppInfo = () => useQuery({ queryKey: qk.appInfo, queryFn: appInfo, staleTime: Infinity });
