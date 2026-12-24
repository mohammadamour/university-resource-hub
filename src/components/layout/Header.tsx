import Link from "next/link";
import { SITE_NAME } from "@/lib/constants";
import { BookmarkDrawerButton } from "@/components/features/BookmarkDrawer";
import HeaderAuthButton from "@/components/features/HeaderAuthButton";
import LogoMark from "@/components/ui/LogoMark";

/**
 * Site header with Reem Kufi branding, bookmark drawer trigger, optional auth pill,
 * and upload CTA. Stays a Server Component so public pages remain static/ISR.
 */
export default function Header() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-line bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex min-h-[76px] max-w-6xl items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6">
        {/* Logo / Brand */}
        <Link
          href="/"
          aria-label={`${SITE_NAME} — الرئيسية`}
          className="flex items-center gap-2 sm:gap-2.5 text-ink transition-opacity hover:opacity-90 shrink-0"
        >
          <LogoMark size={38} priority />
          <span className="font-heading text-xl sm:text-[27px] font-bold leading-none tracking-tight text-ink">
            {SITE_NAME}
          </span>
        </Link>

        {/* Actions Navigation */}
        <nav className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Bookmark drawer trigger — client leaf, keeps Header a Server Component */}
          <BookmarkDrawerButton />

          {/* Optional auth / Study Cockpit link — client leaf, preserves ISR caching */}
          <HeaderAuthButton />

          {/* Share / Upload Resource CTA Button */}
          <Link
            href="/upload"
            className="inline-flex h-[46px] items-center gap-1.5 sm:gap-2 rounded-[14px] bg-btn px-3 sm:px-4.5 text-xs sm:text-[15px] font-semibold text-btn-ink shadow-xs transition-all hover:opacity-95 active:scale-95"
          >
            <svg
              aria-hidden="true"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
            </svg>
            <span className="sm:hidden">شارك</span>
            <span className="hidden sm:inline">شارك ملخصك</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
