/**
 * Detects embedded in-app browsers (WhatsApp, Telegram, Instagram, Facebook, TikTok, etc.)
 * where Google OAuth explicitly refuses login with `403 disallowed_useragent`.
 *
 * Used by AuthModal to prompt students cleanly to open the link in Safari/Chrome
 * instead of hitting an ugly Google error screen.
 */
export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string | null;
}

const KNOWN_IN_APP_PATTERNS: Array<{ re: RegExp; name: string }> = [
  { re: /WhatsApp/i, name: "واتساب" },
  { re: /Instagram/i, name: "إنستغرام" },
  { re: /FBAN|FBAV|FB_IAB/i, name: "فيسبوك" },
  { re: /Telegram/i, name: "تيليجرام" },
  { re: /Snapchat/i, name: "سناب شات" },
  { re: /BytedanceWebview|musical_ly|TikTok/i, name: "تيك توك" },
  { re: /Twitter/i, name: "إكس (تويتر)" },
  { re: /Line\//i, name: "لاين" },
  { re: /MicroMessenger/i, name: "WeChat" },
];

export function detectInAppBrowser(userAgent?: string): InAppBrowserInfo {
  const ua =
    userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent || "" : "");
  if (!ua) return { isInApp: false, appName: null };

  for (const { re, name } of KNOWN_IN_APP_PATTERNS) {
    if (re.test(ua)) {
      return { isInApp: true, appName: name };
    }
  }

  // Android WebView marker (`; wv)`)
  if (/; wv\)/i.test(ua)) {
    return { isInApp: true, appName: "المتصفح الداخلي" };
  }

  return { isInApp: false, appName: null };
}
