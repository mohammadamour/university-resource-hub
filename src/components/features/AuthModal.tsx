"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import { detectInAppBrowser } from "@/lib/in-app-browser";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  nextPath?: string;
}

/**
 * Optional Progressive Identity Modal.
 * - Zero login required to read/download/practice — framed purely as cross-device sync & Study Cockpit.
 * - Detects WhatsApp/Telegram/Instagram in-app WebViews where Google OAuth returns `403 disallowed_useragent`,
 *   offering a 1-tap "Copy link to open in Safari/Chrome" card instead of a broken Google error.
 */
export default function AuthModal({ isOpen, onClose, nextPath }: AuthModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const webViewInfo = isOpen ? detectInAppBrowser() : { isInApp: false, appName: null };

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const supabase = createBrowserSupabase();
      const currentPath =
        nextPath ||
        (typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : "/profile");
      const separator = currentPath.includes("?") ? "&" : "?";
      const safeTarget = `${currentPath}${separator}welcome=1`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            safeTarget
          )}`,
        },
      });

      if (error) {
        setErrorMsg("تعذر بدء تسجيل الدخول عبر Google حالياً. حاول مرة أخرى.");
        setIsLoading(false);
      }
    } catch {
      setErrorMsg("حدث خطأ غير متوقع أثناء الاتصال. تأكد من اتصالك بالإنترنت.");
      setIsLoading(false);
    }
  };

  const handleCopyCurrentLink = () => {
    if (typeof window === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2200);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل الدخول الاختياري"
      dir="rtl"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-[26px] border border-line bg-paper p-6 text-ink shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-hi/35 px-2.5 py-0.5 text-[11px] font-bold text-ink">
              اختياري تماماً
            </span>
            <h2 className="font-heading text-2xl font-bold text-ink">
              حسابك الدراسي في ملخصات
            </h2>
            <p className="text-xs leading-relaxed text-muted">
              كل الملخصات والملفات والكويزات تبقى متاحة مجاناً بدون حساب — سجّل دخولك فقط إذا أردت المزامنة:
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-sm font-bold text-muted hover:text-ink cursor-pointer"
          >
            ✕
          </button>
        </div>

        <ul className="space-y-2.5 rounded-2xl border border-line bg-surface p-4 text-xs sm:text-sm text-ink">
          <li className="flex items-center gap-2.5">
            <span>🔖</span>
            <span>مزامنة موادك وملفاتك المحفوظة بين هاتفك ولابتوبك</span>
          </li>
          <li className="flex items-center gap-2.5">
            <span>🖍️</span>
            <span>نسخ احتياطي لتظليلاتك وملاحظاتك داخل الـ PDF</span>
          </li>
          <li className="flex items-center gap-2.5">
            <span>🎯</span>
            <span>متابعة مواعيد امتحاناتك ونقاط ضعفك في الكويزات</span>
          </li>
          <li className="flex items-center gap-2.5">
            <span>📄</span>
            <span>متابعة قراءة أي ملف من آخر صفحة توقفت عندها</span>
          </li>
        </ul>

        {webViewInfo.isInApp ? (
          <div className="rounded-2xl border border-amber-400/70 bg-amber-50 p-4 space-y-3">
            <p className="text-xs sm:text-sm font-bold text-ink">
              ⚠️ متصفح {webViewInfo.appName || "التطبيق"} يمنع تسجيل الدخول بحساب Google
            </p>
            <p className="text-xs leading-relaxed text-muted">
              لأسباب أمنية من Google، افتح هذه الصفحة في <strong>Safari</strong> أو{" "}
              <strong>Chrome</strong> ثم اضغط «المتابعة بحساب Google».
            </p>
            <button
              type="button"
              onClick={handleCopyCurrentLink}
              className="w-full min-h-[46px] rounded-[14px] bg-btn px-4 text-sm font-bold text-btn-ink hover:opacity-90 active:scale-95 transition-all cursor-pointer"
            >
              {copiedUrl ? "✓ تم نسخ الرابط — افتحه في المتصفح" : "📋 نسخ الرابط للفتح في Safari / Chrome"}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isLoading}
              className="flex w-full min-h-[48px] items-center justify-center gap-3 rounded-[15px] border border-line bg-surface px-4 text-sm font-bold text-ink shadow-xs transition-all hover:border-ink/40 hover:bg-white active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            >
              {isLoading ? (
                <span className="h-4 w-4 rounded-full border-2 border-ink border-t-transparent animate-spin" />
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.11A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.11z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.76c1.76 0 3.34.6 4.58 1.79l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.11c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
              )}
              <span>{isLoading ? "جارٍ التحويل إلى Google..." : "المتابعة بحساب Google"}</span>
            </button>

            {errorMsg && (
              <p className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorMsg}
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-1.5 text-center text-xs font-semibold text-muted hover:text-ink cursor-pointer"
        >
          متابعة كضيف بدون تسجيل دخول
        </button>
      </div>
    </div>,
    document.body
  );
}
