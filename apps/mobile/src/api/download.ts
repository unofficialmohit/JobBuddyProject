import { downloadFile } from '@dr.pogodin/react-native-fs';
import { getBaseUrl } from '@mobile/api/baseUrl';
import { api } from '@mobile/api/client';
import { useSession } from '@mobile/store/session';

/** Saves a file the API answers with, signed in as the user. False when the API does not hand it out. */
export async function downloadFromApi(path: string, toFile: string): Promise<boolean> {
  const download = async () =>
    (
      await downloadFile({
        fromUrl: `${getBaseUrl()}/api/v1${path}`,
        toFile,
        headers: { authorization: `Bearer ${useSession.getState().accessToken}` },
      }).promise
    ).statusCode;
  let status = await download();
  if (status === 401) {
    await api('/me'); // renews an expired session
    status = await download();
  }
  return status === 200;
}
