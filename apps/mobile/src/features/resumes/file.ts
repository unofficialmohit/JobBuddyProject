import { CachesDirectoryPath, mkdir, readFile } from '@dr.pogodin/react-native-fs';
import { errorCodes, isErrorWithCode, keepLocalCopy, pick, saveDocuments, types } from '@react-native-documents/picker';
import { errorCodes as viewErrors, isErrorWithCode as isViewError, viewDocument } from '@react-native-documents/viewer';
import type { ResumeView } from '@jobbuddy/shared';
import { downloadFromApi } from '@mobile/api/download';
import { tx } from '@mobile/i18n';

const PDF = 'application/pdf';
const MAX_BYTES = 2 * 1024 * 1024;

export type PickedFile = { name: string; uri: string };
type ResumeFile = Pick<ResumeView, 'id' | 'fileName'>;

const isCancelled = (e: unknown) => isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED;

/** Lets the user choose a PDF; null when they close the picker. Throws an error whose message can be shown. */
export async function pickResumeFile(): Promise<PickedFile | null> {
  try {
    const [file] = await pick({ type: [types.pdf], mode: 'import' });
    const name = file.name ?? 'resume.pdf';
    if ((file.size ?? 0) > MAX_BYTES) throw new Error(tx('resume.tooBig'));
    const [copy] = await keepLocalCopy({ files: [{ uri: file.uri, fileName: name }], destination: 'cachesDirectory' });
    if (copy.status !== 'success') throw new Error(tx('resume.readFailed'));
    return { name, uri: copy.localUri };
  } catch (e) {
    if (isCancelled(e)) return null;
    throw isErrorWithCode(e) ? new Error(tx('resume.readFailed')) : e;
  }
}

/** The picked PDF as the API takes it. The phone cannot read its text; the server does. */
export const readResumeFile = async (file: PickedFile) => ({
  fileName: file.name,
  contentBase64: await readFile(decodeURI(file.uri.replace(/^file:\/\//, '')), 'base64'),
});

/** Brings a saved resume to the phone's cache, under its own name, and answers with its file:// address. */
async function fetchResume({ id, fileName }: ResumeFile): Promise<string> {
  // no folders in the name, and short enough for the file system in any script
  const name = `${fileName
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .slice(0, 80)}.pdf`;
  const folder = `${CachesDirectoryPath}/resumes/${id}`;
  await mkdir(folder);
  if (!(await downloadFromApi(`/resumes/${id}/file`, `${folder}/${name}`))) throw new Error(tx('resume.readFailed'));
  return `file://${folder.split('/').map(encodeURIComponent).join('/')}/${encodeURIComponent(name)}`;
}

/** Shows a resume in the phone's own PDF viewer. */
export async function openResume(resume: ResumeFile): Promise<void> {
  const uri = await fetchResume(resume);
  try {
    await viewDocument({ uri, mimeType: PDF });
  } catch (e) {
    throw isViewError(e) && e.code === viewErrors.UNABLE_TO_OPEN_FILE_TYPE ? new Error(tx('jobResume.noViewer')) : e;
  }
}

/** Asks where to keep a copy of a resume; false when the user closes that dialog. */
export async function saveResume(resume: ResumeFile): Promise<boolean> {
  const uri = await fetchResume(resume);
  try {
    const [saved] = await saveDocuments({ sourceUris: [uri], copy: true, mimeType: PDF, fileName: resume.fileName });
    if (saved.error) throw new Error(saved.error);
    return true;
  } catch (e) {
    if (isCancelled(e)) return false;
    throw e;
  }
}
