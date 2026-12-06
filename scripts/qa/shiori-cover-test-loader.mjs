// Test-only shim: production's Next bundler enforces the server-only boundary.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true };
  if (specifier.startsWith('@/')) {
    const { pathToFileURL } = await import('node:url');
    const { resolve } = await import('node:path');
    return nextResolve(pathToFileURL(resolve(process.cwd(), 'src', specifier.slice(2) + '.ts')).href, context);
  }
  return nextResolve(specifier, context);
}
