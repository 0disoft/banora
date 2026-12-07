import { CliError } from './io.js';

export async function exportStudyCommand(
  input: string | boolean | undefined,
  read: (path: string, maximumBytes: number) => Promise<Buffer>,
) {
  if (typeof input !== 'string')
    throw new CliError('usage', 'study-export requires --input PROJECT.');
  let sdk: typeof import('@0disoft/banora/study-project');
  try {
    sdk = await import('@0disoft/banora/study-project');
  } catch {
    throw new CliError('input', 'Study export requires the Banora SDK study-project entrypoint.');
  }
  const bytes = await read(input, sdk.STUDY_PROJECT_LIMITS.bytes);
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return await sdk.exportStudyProject(text);
  } catch {
    throw new CliError('input', 'Invalid study project or no material to publish.');
  }
}
