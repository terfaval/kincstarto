import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import ts from 'typescript';

const roots = [
  'src/lib/spiritLibrary.ts', 'src/features/shiori/covers/server.ts',
  'src/lib/kclShioriRepo.ts', 'src/lib/kclYasuragiRepo.ts',
  'src/lib/kclYasuragiLocalRead.ts', 'src/lib/yogiKnowledgeStore.ts',
  'src/lib/kclYasuragiV1Repo.ts', 'src/lib/kclKaoriRepo.ts',
];

function localImport(from, specifier) {
  const base = specifier.startsWith('@/') ? resolve('src', specifier.slice(2)) :
    specifier.startsWith('.') ? resolve(dirname(from), specifier) : null;
  if (!base) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')])
    if (existsSync(candidate)) return candidate;
  return null;
}

test('ordinary public read module graphs do not initialize Sharp', () => {
  const visited = new Set();
  const visit = (path, chain) => {
    if (visited.has(path)) return;
    visited.add(path);
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    for (const statement of source.statements) {
      let specifier;
      if (ts.isImportDeclaration(statement) && !statement.importClause?.isTypeOnly)
        specifier = statement.moduleSpecifier.text;
      else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly && statement.moduleSpecifier)
        specifier = statement.moduleSpecifier.text;
      if (!specifier) continue;
      assert.ok(specifier !== 'sharp' && !specifier.startsWith('@img/sharp'),
        `Public read loads native image processing: ${[...chain, path, specifier].join(' -> ')}`);
      const next = localImport(path, specifier);
      if (next) visit(next, [...chain, path]);
    }
  };
  for (const root of roots) visit(resolve(root), []);
  assert.ok(visited.size > roots.length, 'The public read dependency graph was not traversed');
});
