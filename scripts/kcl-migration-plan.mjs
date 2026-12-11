/** Offline, read-only comparison. An inventory or a plan cannot authorize import or release. */
import { readFile } from 'node:fs/promises';
import { planKclMigration } from '../src/lib/kclMigrationPlan.ts';

const [sourcePath, targetPath, extra] = process.argv.slice(2);
if (!sourcePath || extra !== undefined) {
  process.stderr.write('Usage: kcl-migration-plan <source-inventory.json> [target-inventory.json]\n');
  process.exitCode = 2;
} else try {
  async function inventory(path) {
    const bytes = await readFile(path);
    if (bytes.length > 10_000_000) throw new Error('Inventory exceeds bound');
    return JSON.parse(bytes.toString('utf8'));
  }
  const source = await inventory(sourcePath);
  const target = targetPath ? await inventory(targetPath) : null;
  process.stdout.write(`${JSON.stringify(planKclMigration(source, target))}\n`);
} catch {
  process.stderr.write('KCL migration plan rejected invalid or inconsistent inventory; no plan produced.\n');
  process.exitCode = 1;
}
