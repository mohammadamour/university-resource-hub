"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import AuthModal from "@/components/features/AuthModal";
import { syncGuestDataToCloud } from "@/lib/guest-cloud-sync";

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/**
 * Lightweight client leaf rendered inside Header.tsx so the header stays a Server
 * Component and public routes (`/`, `/courses/[slug]`) remain 100% static ISR.
 */
export default function HeaderAuthButton() {
  const isHydrated = useIsHydrated();
  const [user, setUser] = useState<User | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) {
          setUser(data.session?.user ?? null);
        }
      })
      .catch(() => {});

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setUser(session?.user ?? null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Automatically merge local guest data once right after returning from OAuth (?welcome=1)
  useEffect(() => {
    if (!user || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("welcome") !== "1") return;

    const claimedKey = `molakhasat:claimed:${user.id}`;
    if (window.sessionStorage.getItem(claimedKey) === "1") return;
    window.sessionStorage.setItem(claimedKey, "1");

    syncGuestDataToCloud().catch(() => {});
  }, [user]);

  if (!isHydrated) {
    return (
      <div
        aria-hidden="true"
        className="h-[46px] w-[46px] rounded-[14px] border border-line bg-surface"
      />
    );
  }

  if (user) {
    const displayName =
      (user.user_metadata?.display_name as string | undefined) ||
      (user.user_metadata?.full_name as string | undefined) ||
      (user.user_metadata?.name as string | undefined) ||
      user.email ||
      "ح";
    const avatarUrl =
      (user.user_metadata?.avatar_url as string | undefined) ||
      (user.user_metadata?.picture as string | undefined) ||
      null;
    const initial = displayName.trim().charAt(0).toUpperCase() || "ح";

    return (
      <Link
        href="/profile"
        title="حسابي الدراسي"
        aria-label="حسابي الدراسي"
        className="inline-flex h-[46px] w-[46px] sm:w-auto sm:px-3 items-center justify-center gap-2 rounded-[14px] border border-line bg-surface text-ink transition-all hover:border-ink/40 active:scale-95"
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt={displayName}
            referrerPolicy="no-referrer"
            className="h-7 w-7 rounded-full object-cover border border-line"
          />
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-hi text-xs font-heading font-bold text-ink">
            {initial}
          </span>
        )}
        <span className="hidden sm:inline text-xs font-bold text-ink max-w-[90px] truncate">
          حسابي
        </span>
      </Link>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsModalOpen(true)}
        aria-label="تسجيل الدخول (اختياري)"
        title="تسجيل الدخول لمزامنة بياناتك"
        className="inline-flex h-[46px] w-[46px] sm:w-auto sm:px-3 items-center justify-center gap-1.5 rounded-[14px] border border-line bg-surface text-ink transition-all hover:border-ink/40 active:scale-95 cursor-pointer"
      >
        <svg
          aria-hidden="true"
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 21a8 8 0 0 0-16 0" />
          <circle cx="12" cy="7" r="4" />
        </svg>
        <span className="hidden sm:inline text-xs font-bold">دخول</span>
      </button>

      <AuthModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </>
  );
}
