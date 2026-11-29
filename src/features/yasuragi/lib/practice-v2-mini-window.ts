/** Document PiP is an optional presentation host, never a practice/session owner. */
type DocumentPipApi = { requestWindow(options: { width: number; height: number; disallowReturnToOpener?: boolean }): Promise<Window> };
export type MiniWindowHost = { window: Window; mount: HTMLDivElement; dispose: () => void };

function pipApi(opener: Window): DocumentPipApi | undefined {
  return (opener as Window & { documentPictureInPicture?: DocumentPipApi }).documentPictureInPicture;
}

export function supportsMiniWindow(opener: Window): boolean {
  return opener.isSecureContext && opener.top === opener && typeof pipApi(opener)?.requestWindow === "function";
}

/** Must be called directly from a click, before awaiting anything else. */
export async function requestMiniWindow(opener: Window): Promise<Window> {
  const api = pipApi(opener);
  if (!supportsMiniWindow(opener) || !api) throw new Error("Document PiP unavailable");
  return api.requestWindow({ width: 420, height: 390, disallowReturnToOpener: true });
}

/** Reuse the host's stylesheet/font classes and time theme; no copied app scripts. */
export function mountMiniWindow(opener: Window, popup: Window, onClosed: () => void): MiniWindowHost {
  const source = opener.document;
  const doc = popup.document;
  doc.title = "Yasuragi · Minilejátszó";
  doc.documentElement.lang = "hu";
  doc.documentElement.className = source.documentElement.className;
  doc.body.className = source.body.className;
  const base = doc.createElement("base");
  base.href = source.baseURI;
  doc.head.appendChild(base);
  for (const style of source.querySelectorAll<HTMLStyleElement | HTMLLinkElement>('style, link[rel="stylesheet"]')) {
    const copy = doc.importNode(style, true);
    if (style.tagName === "LINK") (copy as HTMLLinkElement).href = (style as HTMLLinkElement).href;
    doc.head.appendChild(copy);
  }
  doc.documentElement.style.cssText = "margin:0;padding:0;overflow:hidden;";
  doc.body.style.cssText = "margin:0;padding:0;overflow:hidden;background-image:none;min-height:0;";
  const mount = doc.createElement("div");
  mount.id = "yasuragi-mini-root";
  doc.body.appendChild(mount);
  const syncTheme = () => {
    const theme = source.documentElement.getAttribute("data-time-theme");
    if (theme === null) doc.documentElement.removeAttribute("data-time-theme");
    else doc.documentElement.setAttribute("data-time-theme", theme);
  };
  syncTheme();
  const observer = new MutationObserver(syncTheme);
  observer.observe(source.documentElement, { attributes: true, attributeFilter: ["data-time-theme"] });
  let disposed = false;
  function detach() {
    if (disposed) return false;
    disposed = true;
    observer.disconnect();
    popup.removeEventListener("pagehide", onPageHide);
    return true;
  }
  function onPageHide() {
    if (detach()) onClosed();
  }
  popup.addEventListener("pagehide", onPageHide, { once: true });
  return {
    window: popup, mount,
    dispose() {
      if (detach() && !popup.closed) popup.close();
    },
  };
}
