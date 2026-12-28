import { Platform, Share } from 'react-native';
import { CachesDirectoryPath, exists, mkdir, unlink } from '@dr.pogodin/react-native-fs';
import { logsPdfName, type Runtime } from '@jobbuddy/shared';
import { downloadFromApi } from '@mobile/api/download';
import { shareFile } from '@mobile/features/settings/about/native';
import { tx } from '@mobile/i18n';

/** Gets the runtime's logs as a PDF and opens the phone's share sheet with it. */
export async function shareLogsPdf(runtime: Runtime): Promise<void> {
  const folder = `${CachesDirectoryPath}/logs`;
  // the one shared last time is done with by now
  if (await exists(folder)) await unlink(folder);
  await mkdir(folder);
  const path = `${folder}/${logsPdfName(runtime, new Date())}`;
  if (!(await downloadFromApi(`/system/logs/pdf?runtime=${runtime}`, path))) throw new Error(tx('system.pdfFailed'));
  if (Platform.OS === 'android') await shareFile(path, 'application/pdf');
  else await Share.share({ url: `file://${path}` });
}
