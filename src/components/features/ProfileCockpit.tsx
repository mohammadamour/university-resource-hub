"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import AuthModal from "@/components/features/AuthModal";
import {
  getTotalClaimedCount,
  syncGuestDataToCloud,
} from "@/lib/guest-cloud-sync";
import { getPdfNightMode, savePdfNightMode } from "@/lib/pdf-reader-prefs";
import { listAllLocalAnnotations } from "@/lib/pdf-annotations";

export interface CockpitProfile {
  id: string;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  majorSlug: string;
  academicLevel: string;
  role: string;
}

export interface CockpitPinnedCourse {
  id: string;
  slug: string;
  title: string;
  courseCode: string | null;
  midtermDate: string | null;
  finalDate: string | null;
}

export interface CockpitSavedResource {
  id: string;
  title: string;
  type: string;
  courseSlug: string;
  courseTitle: string;
}

export interface CockpitRecentRead {
  resourceId: string;
  title: string;
  courseSlug: string;
  courseTitle: string;
  lastPage: number;
  totalPages: number | null;
  updatedAt: string;
}

export interface CockpitAnnotatedFile {
  resourceId: string;
  title: string;
  courseSlug: string;
  courseTitle: string;
  annotationCount: number;
  starredCount: number;
  source: "cloud" | "local";
}

export interface CockpitWeakTopic {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  topic: string;
  totalAnswered: number;
  correctCount: number;
  accuracyPct: number;
}

export interface CockpitQuizAttempt {
  id: string;
  courseSlug: string;
  courseTitle: string;
  score: number;
  totalQuestions: number;
  scorePercentage: number;
  completedAt: string;
}

export interface CockpitContribution {
  id: string;
  title: string;
  status: string;
  courseSlug: string;
  courseTitle: string;
  viewsCount: number;
  downloadsCount: number;
  createdAt: string;
}

interface ProfileCockpitProps {
  isAuthenticated: boolean;
  profile: CockpitProfile | null;
  pinnedCourses: CockpitPinnedCourse[];
  savedResources: CockpitSavedResource[];
  recentReads: CockpitRecentRead[];
  cloudAnnotatedFiles: CockpitAnnotatedFile[];
  weakTopics: CockpitWeakTopic[];
  recentAttempts: CockpitQuizAttempt[];
  contributions: CockpitContribution[];
  pendingMigration?: boolean;
}

const MAJOR_OPTIONS = [
  { value: "", label: "اختر تخصصك (اختياري)" },
  { value: "cs", label: "علم الحاسوب (CS)" },
  { value: "se", label: "هندسة البرمجيات (SE)" },
  { value: "cy", label: "الأمن السيبراني" },
  { value: "ds", label: "علم البيانات والذكاء الاصطناعي" },
  { value: "cis", label: "نظم المعلومات الحاسوبية" },
  { value: "other", label: "تخصص آخر" },
];

const LEVEL_OPTIONS = [
  { value: "", label: "السنة الدراسية (اختياري)" },
  { value: "1", label: "سنة أولى (سنفور 🐣)" },
  { value: "2", label: "سنة ثانية" },
  { value: "3", label: "سنة ثالثة" },
  { value: "4", label: "سنة رابعة / خريج" },
];

function daysUntil(isoDate: string | null): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  return diffDays >= 0 ? diffDays : null;
}

function formatArabicDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("ar-JO", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

const NIGHT_MODE_EVENT = "molakhasat:night-mode-change";

function subscribeNightMode(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(NIGHT_MODE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(NIGHT_MODE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export default function ProfileCockpit({
  isAuthenticated,
  profile,
  pinnedCourses,
  savedResources,
  recentReads,
  cloudAnnotatedFiles,
  weakTopics,
  recentAttempts,
  contributions,
  pendingMigration = false,
}: ProfileCockpitProps) {
  const router = useRouter();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Editable profile fields
  const [displayName, setDisplayName] = useState(profile?.displayName || "");
  const [majorSlug, setMajorSlug] = useState(profile?.majorSlug || "");
  const [academicLevel, setAcademicLevel] = useState(profile?.academicLevel || "");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Preferences & sync feedback (useSyncExternalStore avoids hydration mismatch & set-state-in-effect)
  const defaultNightMode = useSyncExternalStore(
    subscribeNightMode,
    getPdfNightMode,
    () => false
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [localOnlyAnnotated, setLocalOnlyAnnotated] = useState<CockpitAnnotatedFile[]>([]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Hydrate any local-only IndexedDB annotated PDFs asynchronously
  useEffect(() => {
    let cancelled = false;
    listAllLocalAnnotations()
      .then((docs) => {
        if (cancelled) return;
        const cloudIds = new Set(cloudAnnotatedFiles.map((f) => f.resourceId));
        const mapped: CockpitAnnotatedFile[] = [];
        for (const doc of docs) {
          if (cloudIds.has(doc.resourceId)) continue;
          let count = 0;
          for (const list of Object.values(doc.pages || {})) {
            count += list.length;
          }
          const starCount = doc.starredPages?.length || 0;
          if (count === 0 && starCount === 0) continue;
          mapped.push({
            resourceId: doc.resourceId,
            title: doc.meta?.title || "ملف محفوظ على جهازك",
            courseSlug: doc.meta?.courseSlug || "",
            courseTitle: doc.meta?.courseTitle || "",
            annotationCount: count,
            starredCount: starCount,
            source: "local",
          });
        }
        setLocalOnlyAnnotated(mapped);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cloudAnnotatedFiles]);

  // Run one-time auto-merge if student just landed from Google OAuth (?welcome=1)
  useEffect(() => {
    if (!isAuthenticated || !profile || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("welcome") !== "1") return;

    const claimedKey = `molakhasat:profile_welcome:${profile.id}`;
    if (window.sessionStorage.getItem(claimedKey) === "1") return;
    window.sessionStorage.setItem(claimedKey, "1");

    let cancelled = false;
    syncGuestDataToCloud()
      .then((summary) => {
        if (cancelled) return;
        const total = getTotalClaimedCount(summary);
        if (total > 0 && summary) {
          setStatusMessage(
            `✓ تم ربط بياناتك بنجاح (${summary.courses} مواد، ${summary.resources} ملفات، ${summary.progress} قراءات، ${summary.quizzes} كويزات)`
          );
          router.refresh();
        }
        url.searchParams.delete("welcome");
        window.history.replaceState({}, "", url.pathname + url.search);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, profile, router]);

  // Guest Landing View inside /profile
  if (!isAuthenticated || !profile) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-10 text-center" dir="rtl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-hi/35 text-3xl">
          🎓
        </div>
        <h1 className="font-heading text-3xl font-bold text-ink">
          حسابك الدراسي في ملخصات
        </h1>
        <p className="mx-auto max-w-md text-sm sm:text-base leading-relaxed text-muted">
          يمكنك استخدام كل الملخصات والملفات والكويزات مجاناً بدون حساب. تسجيل الدخول الاختياري يمنحك لوحة تحكم تجمع موادك، ملاحظاتك، مواعيد امتحاناتك، ونقاط ضعفك على كل أجهزتك.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setIsAuthModalOpen(true)}
            className="min-h-[48px] rounded-[15px] bg-btn px-6 text-sm font-bold text-btn-ink shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer"
          >
            المتابعة بحساب Google
          </button>
          <Link
            href="/"
            className="min-h-[48px] inline-flex items-center rounded-[15px] border border-line bg-surface px-5 text-sm font-semibold text-ink hover:border-ink/40 transition-all"
          >
            تصفح المواد كضيف
          </Link>
        </div>

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          nextPath="/profile"
        />
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setStatusMessage(null);
    try {
      const supabase = createBrowserSupabase();
      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: displayName.trim().slice(0, 60),
          major_slug: majorSlug || null,
          academic_level: academicLevel || null,
        })
        .eq("id", profile.id);

      if (error) {
        setStatusMessage("تعذر حفظ التغييرات حالياً. تأكد من تشغيل تحديث قاعدة البيانات.");
      } else {
        setStatusMessage("تم حفظ بيانات ملفك الشخصي ✓");
        router.refresh();
      }
    } catch {
      setStatusMessage("حدث خطأ غير متوقع أثناء الحفظ.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleManualSync = async () => {
    setIsSyncing(true);
    setStatusMessage(null);
    try {
      const summary = await syncGuestDataToCloud();
      const total = getTotalClaimedCount(summary);
      setStatusMessage(
        total > 0 && summary
          ? `✓ تمت مزامنة ${summary.courses} مواد، ${summary.resources} ملفات، ${summary.annotationPages} صفحات ملاحظات، و ${summary.quizzes} كويزات.`
          : "كل بيانات هذا الجهاز مزامنة ومحدّثة بالفعل ✓"
      );
      router.refresh();
    } catch {
      setStatusMessage("تعذرت المزامنة حالياً، حاول مرة أخرى.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = createBrowserSupabase();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch("/api/profile/delete", { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setStatusMessage(json.error || "تعذر حذف الحساب حالياً.");
        setIsDeleting(false);
        setShowDeleteConfirm(false);
        return;
      }
      const supabase = createBrowserSupabase();
      await supabase.auth.signOut();
      router.push("/");
      router.refresh();
    } catch {
      setStatusMessage("حدث خطأ أثناء حذف الحساب.");
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  // Upcoming exam countdowns across pinned courses
  const upcomingExams = pinnedCourses
    .flatMap((course) => {
      const list: Array<{
        key: string;
        courseSlug: string;
        courseTitle: string;
        label: string;
        date: string;
        daysLeft: number;
      }> = [];
      const midDays = daysUntil(course.midtermDate);
      if (course.midtermDate && midDays !== null) {
        list.push({
          key: `${course.id}-mid`,
          courseSlug: course.slug,
          courseTitle: course.title,
          label: "امتحان الميد",
          date: course.midtermDate,
          daysLeft: midDays,
        });
      }
      const finDays = daysUntil(course.finalDate);
      if (course.finalDate && finDays !== null) {
        list.push({
          key: `${course.id}-fin`,
          courseSlug: course.slug,
          courseTitle: course.title,
          label: "امتحان الفاينل",
          date: course.finalDate,
          daysLeft: finDays,
        });
      }
      return list;
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const allAnnotatedFiles = [...cloudAnnotatedFiles, ...localOnlyAnnotated];
  const initial = (displayName || profile.email || "ط").trim().charAt(0).toUpperCase();

  return (
    <div className="space-y-6 pb-10" dir="rtl">
      {pendingMigration && (
        <div className="rounded-2xl border border-amber-400/70 bg-amber-50 p-4 text-xs sm:text-sm text-ink">
          بعض جداول المزامنة السحابية (`pdf_progress` / `pdf_annotations`) بانتظار تشغيل الترحيل في Supabase — حسابك يعمل طبيعياً الآن.
        </div>
      )}

      {statusMessage && (
        <div className="rounded-2xl border border-hi/70 bg-hi/20 px-4 py-3 text-xs sm:text-sm font-semibold text-ink flex items-center justify-between gap-2">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-muted hover:text-ink cursor-pointer"
            aria-label="إخفاء الرسالة"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1. Identity Header + Editable Info */}
      <section className="rounded-[24px] border border-line bg-surface p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {profile.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatarUrl}
                alt={displayName || "صورة الحساب"}
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-2xl border border-line object-cover shrink-0"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-hi font-heading text-2xl font-bold text-ink">
                {initial}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-heading text-xl sm:text-2xl font-bold text-ink truncate">
                  {displayName || "طالب ملخصات"}
                </h1>
                <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-[11px] font-bold text-muted">
                  مجاني
                </span>
              </div>
              {profile.email && (
                <p dir="ltr" className="text-xs text-muted truncate text-right">
                  {profile.email}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleManualSync}
              disabled={isSyncing}
              className="min-h-[42px] rounded-xl border border-line bg-paper px-3.5 text-xs font-bold text-ink hover:border-ink/40 active:scale-95 transition-all disabled:opacity-60 cursor-pointer"
            >
              {isSyncing ? "جارٍ المزامنة..." : "↻ مزامنة بيانات الجهاز"}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[42px] rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-muted hover:text-ink hover:border-ink/40 cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>

        {/* Inline editable basic details (16px controls prevent iOS auto-zoom) */}
        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-line/70">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="الاسم المعروض"
            maxLength={60}
            className="h-11 rounded-xl border border-line bg-paper px-3 text-[16px] text-ink outline-none focus:border-ink"
          />
          <select
            value={majorSlug}
            onChange={(e) => setMajorSlug(e.target.value)}
            className="h-11 rounded-xl border border-line bg-paper px-3 text-[16px] text-ink outline-none focus:border-ink"
          >
            {MAJOR_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <select
              value={academicLevel}
              onChange={(e) => setAcademicLevel(e.target.value)}
              className="h-11 flex-1 min-w-0 rounded-xl border border-line bg-paper px-3 text-[16px] text-ink outline-none focus:border-ink"
            >
              {LEVEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={isSavingProfile}
              className="h-11 shrink-0 rounded-xl bg-btn px-4 text-xs font-bold text-btn-ink hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              {isSavingProfile ? "..." : "حفظ"}
            </button>
          </div>
        </form>
      </section>

      {/* 2. Quick Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "موادي المثبتة", value: pinnedCourses.length, icon: "📌" },
          { label: "ملفات محفوظة", value: savedResources.length, icon: "🔖" },
          { label: "كويزات منجزة", value: recentAttempts.length, icon: "✨" },
          { label: "ملفات بملاحظات", value: allAnnotatedFiles.length, icon: "🖍️" },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-line bg-surface p-4 flex items-center gap-3"
          >
            <span className="text-2xl">{stat.icon}</span>
            <div>
              <p className="font-mono text-xl font-bold text-ink leading-tight">
                {stat.value}
              </p>
              <p className="text-[11px] text-muted">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* 3. Upcoming Exam Countdown (uses existing courses.midterm_exam_date/final_exam_date) */}
      {upcomingExams.length > 0 && (
        <section className="rounded-[22px] border border-hi/60 bg-hi/15 p-5 space-y-3">
          <h2 className="font-heading text-xl font-bold text-ink flex items-center gap-2">
            <span>📅</span>
            <span>امتحاناتك القادمة</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {upcomingExams.slice(0, 6).map((exam) => (
              <Link
                key={exam.key}
                href={`/courses/${exam.courseSlug}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5 hover:border-ink/40 transition-all"
              >
                <div className="min-w-0">
                  <p className="font-bold text-sm text-ink truncate">{exam.courseTitle}</p>
                  <p className="text-xs text-muted">
                    {exam.label} • {formatArabicDateShort(exam.date)}
                  </p>
                </div>
                <span className="shrink-0 rounded-xl bg-btn px-3 py-1.5 text-xs font-bold text-btn-ink">
                  {exam.daysLeft === 0 ? "اليوم!" : `بعد ${exam.daysLeft} يوم`}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 4. Continue Studying (PDF reading positions synced cross-device) */}
      <section className="rounded-[22px] border border-line bg-surface p-5 space-y-3">
        <h2 className="font-heading text-xl font-bold text-ink flex items-center gap-2">
          <span>📖</span>
          <span>تابع من حيث توقفت</span>
        </h2>
        {recentReads.length === 0 ? (
          <p className="text-sm text-muted">
            افتح أي ملخص أو ملف PDF داخل الموقع وسيظهر هنا تلقائياً لمتابعته من أي جهاز.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {recentReads.map((item) => {
              const pct =
                item.totalPages && item.totalPages > 0
                  ? Math.min(100, Math.round((item.lastPage / item.totalPages) * 100))
                  : null;
              return (
                <Link
                  key={item.resourceId}
                  href={`/courses/${item.courseSlug}?file=${encodeURIComponent(
                    item.resourceId
                  )}&page=${item.lastPage}`}
                  className="rounded-2xl border border-line bg-paper/60 p-4 hover:border-ink/40 hover:bg-paper transition-all space-y-2"
                >
                  <p className="font-bold text-sm text-ink line-clamp-1">{item.title}</p>
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span className="truncate">{item.courseTitle}</span>
                    <span className="font-mono font-semibold text-ink shrink-0">
                      ص {item.lastPage}
                      {item.totalPages ? ` / ${item.totalPages}` : ""}
                    </span>
                  </div>
                  {pct !== null && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-brand-green"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Weak Topics Mastery (from quiz_attempt_answers) */}
      <section className="rounded-[22px] border border-line bg-surface p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-heading text-xl font-bold text-ink flex items-center gap-2">
            <span>🎯</span>
            <span>نقاط تحتاج مراجعة في الكويزات</span>
          </h2>
          {recentAttempts.length > 0 && (
            <span className="text-xs text-muted">
              مبني على آخر {recentAttempts.length} محاولة
            </span>
          )}
        </div>

        {weakTopics.length === 0 ? (
          <p className="text-sm text-muted">
            أنهِ كويزاً في أي مادة وسنلخص لك المواضيع التي أخطأت فيها لتراجعها قبل الامتحان.
          </p>
        ) : (
          <div className="space-y-2.5">
            {weakTopics.map((wt) => (
              <Link
                key={`${wt.courseId}-${wt.topic}`}
                href={`/courses/${wt.courseSlug}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-paper/50 p-3.5 hover:border-ink/40 transition-all"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                    <span className="font-bold text-ink truncate">{wt.topic}</span>
                    <span className="font-mono font-bold text-[#A8361C] shrink-0">
                      {wt.accuracyPct}% ({wt.correctCount}/{wt.totalAnswered})
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-[#A8361C]"
                      style={{ width: `${wt.accuracyPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted">{wt.courseTitle}</p>
                </div>
                <span className="shrink-0 rounded-xl bg-btn px-3 py-2 text-xs font-bold text-btn-ink">
                  تدرّب
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 6. My Annotated PDFs & Starred Pages */}
      <section className="rounded-[22px] border border-line bg-surface p-5 space-y-3">
        <h2 className="font-heading text-xl font-bold text-ink flex items-center gap-2">
          <span>🖍️</span>
          <span>ملفاتي المحدّدة والملاحظات</span>
        </h2>
        {allAnnotatedFiles.length === 0 ? (
          <p className="text-sm text-muted">
            افتح أي ملف PDF واضغط زر «تعديل» لتظليل السطور المهمة أو إضافة ملاحظاتك العربية.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {allAnnotatedFiles.map((file) => {
              const href = file.courseSlug
                ? `/courses/${file.courseSlug}?file=${encodeURIComponent(file.resourceId)}`
                : "/";
              return (
                <Link
                  key={`${file.source}-${file.resourceId}`}
                  href={href}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-paper/50 p-3.5 hover:border-ink/40 transition-all"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-ink truncate">{file.title}</p>
                    <p className="text-xs text-muted truncate">
                      {file.courseTitle || "مادة"}
                      {file.annotationCount > 0 && ` • ${file.annotationCount} تعديل`}
                      {file.starredCount > 0 && ` • ⭐ ${file.starredCount}`}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold ${
                      file.source === "cloud"
                        ? "bg-emerald-500/15 text-emerald-800"
                        : "bg-amber-500/15 text-amber-800"
                    }`}
                  >
                    {file.source === "cloud" ? "مزامن ☁️" : "محلي"}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 7. Pinned Courses & Saved Resources */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-[22px] border border-line bg-surface p-5 space-y-3">
          <h2 className="font-heading text-lg font-bold text-ink">📌 موادي المثبتة</h2>
          {pinnedCourses.length === 0 ? (
            <p className="text-xs text-muted">لم تثبت أي مادة بعد من الصفحة الرئيسية.</p>
          ) : (
            <ul className="space-y-2">
              {pinnedCourses.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/courses/${c.slug}`}
                    className="flex items-center justify-between rounded-xl border border-line bg-paper/40 px-3 py-2.5 text-sm font-semibold text-ink hover:border-ink/40"
                  >
                    <span className="truncate">{c.title}</span>
                    {c.courseCode && (
                      <span className="font-mono text-[11px] text-muted shrink-0">
                        {c.courseCode}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[22px] border border-line bg-surface p-5 space-y-3">
          <h2 className="font-heading text-lg font-bold text-ink">🔖 ملخصاتي المحفوظة</h2>
          {savedResources.length === 0 ? (
            <p className="text-xs text-muted">اضغط علامة الحفظ بجانب أي ملخص للرجوع إليه هنا.</p>
          ) : (
            <ul className="space-y-2">
              {savedResources.slice(0, 8).map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/courses/${r.courseSlug}?res=${encodeURIComponent(r.id)}`}
                    className="block rounded-xl border border-line bg-paper/40 px-3 py-2.5 hover:border-ink/40"
                  >
                    <p className="text-sm font-semibold text-ink truncate">{r.title}</p>
                    <p className="text-[11px] text-muted truncate">{r.courseTitle}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 8. Contributions History */}
      {contributions.length > 0 && (
        <section className="rounded-[22px] border border-line bg-surface p-5 space-y-3">
          <h2 className="font-heading text-xl font-bold text-ink flex items-center gap-2">
            <span>🌟</span>
            <span>مساهماتي ({contributions.length})</span>
          </h2>
          <div className="space-y-2">
            {contributions.map((item) => (
              <Link
                key={item.id}
                href={`/courses/${item.courseSlug}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper/40 p-3 hover:border-ink/40"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink truncate">{item.title}</p>
                  <p className="text-xs text-muted">
                    {item.courseTitle} • 👁 {item.viewsCount} • ⬇ {item.downloadsCount}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    item.status === "active"
                      ? "bg-emerald-500/15 text-emerald-800"
                      : "bg-amber-500/15 text-amber-800"
                  }`}
                >
                  {item.status === "active" ? "معتمد ✓" : "قيد المراجعة"}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 9. Preferences & Privacy / Account Deletion */}
      <section className="rounded-[22px] border border-line bg-surface p-5 space-y-4">
        <h2 className="font-heading text-lg font-bold text-ink">⚙️ الإعدادات والخصوصية</h2>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-ink">الوضع الليلي الافتراضي لقارئ PDF</p>
            <p className="text-xs text-muted">يُطبّق تلقائياً عند فتح أي ملخص ليلاً.</p>
          </div>
          <button
            type="button"
            aria-pressed={defaultNightMode}
            onClick={() => {
              const next = !defaultNightMode;
              savePdfNightMode(next);
              window.dispatchEvent(new Event(NIGHT_MODE_EVENT));
            }}
            className={`min-h-[38px] rounded-full px-4 text-xs font-bold transition-colors cursor-pointer ${
              defaultNightMode
                ? "bg-hi text-ink"
                : "border border-line bg-paper text-muted"
            }`}
          >
            {defaultNightMode ? "مفعّل 🌙" : "متوقف"}
          </button>
        </div>

        {profile.role !== "super_admin" && (
          <div className="border-t border-line/70 pt-4 flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs text-muted">
              يمكنك حذف حسابك وجميع بياناتك المزامَنة نهائياً في أي وقت.
            </p>
            {!showDeleteConfirm ? (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 cursor-pointer"
              >
                حذف حسابي وبياناتي
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="rounded-xl border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDeleteAccount}
                  className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                >
                  {isDeleting ? "جارٍ الحذف..." : "تأكيد الحذف النهائي"}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
