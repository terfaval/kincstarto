import { createKclWorkspaceBackup, restoreKclWorkspaceBackup } from '../src/lib/kclWorkspaceBackup.ts';

const [action, source, target] = process.argv.slice(2);
if (!['backup', 'restore'].includes(action) || !source || !target || process.argv.length !== 5) {
  process.stderr.write('Usage: node --experimental-strip-types --experimental-loader ./scripts/qa/shiori-cover-test-loader.mjs scripts/kcl-workspace-backup.mjs <backup|restore> <absolute-source> <absolute-new-target>\n');
  process.exitCode = 2;
} else {
  try {
    const result = action === 'backup'
      ? await createKclWorkspaceBackup(source, target)
      : await restoreKclWorkspaceBackup(source, target);
    process.stdout.write(`${action} verified: ${result.files.length} files\n`);
  } catch (error) {
    process.stderr.write(`KCL workspace ${action} failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
