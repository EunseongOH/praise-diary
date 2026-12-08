import { SafeArea } from '@apps-in-toss/web-framework';

/** The last bottom inset the Toss SDK reported, or null outside Toss (the sandbox screen diagnostics show it). */
export let sdkBottomInset: number | null = null;

/**
 * Inside Toss the SDK, not CSS env(), owns the bottom safe area: the container knows whether the WebView already ends
 * above the system navigation bar, and env() can report the bar's height even when it does not cover the page (the tab
 * bar then floats above an empty band). One token (--safe-bottom, tokens.css) carries the value everywhere.
 * Outside Toss the SDK has no constants and throws, so the CSS env() default stays.
 */
export function followSafeArea(root = document.documentElement) {
  const apply = (insets: { bottom: number }) => {
    const bottom = Number(insets?.bottom);
    if (!Number.isFinite(bottom)) return;
    sdkBottomInset = Math.max(0, bottom);
    root.style.setProperty('--safe-bottom', `${sdkBottomInset}px`);
  };
  try {
    apply(SafeArea.get());
    return SafeArea.subscribe({ onEvent: apply });
  } catch {
    return () => {};
  }
}
