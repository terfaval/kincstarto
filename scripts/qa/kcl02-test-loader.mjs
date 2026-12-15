import { pathToFileURL } from 'node:url';
import { resolve as resolvePath } from 'node:path';
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true };
  if (specifier === '@vercel/blob') return nextResolve(pathToFileURL(resolvePath(process.cwd(), 'scripts/qa/fixtures/kcl02-blob.mjs')).href, context);
  if (specifier.startsWith('@/')) return nextResolve(pathToFileURL(resolvePath(process.cwd(), 'src', specifier.slice(2) + '.ts')).href, context);
  if (specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
  return nextResolve(specifier, context);
}
