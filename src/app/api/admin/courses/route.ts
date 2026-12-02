import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminRequest } from "@/lib/admin-auth";

/** Normalizes a raw course slug into lowercase kebab-case ASCII. */
function cleanCourseSlug(rawSlug: string): string {
  return rawSlug
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

interface ParsedCoursePayload {
  departmentId: string;
  title: string;
  cleanedSlug: string;
  courseCode: string | null;
  description: string | null;
  displayOrder: number;
}

/** Validates shared course fields for both creation (POST) and editing (PATCH). */
function validateCoursePayload(body: Record<string, unknown>):
  | { data: ParsedCoursePayload }
  | { error: string; status: number } {
  const { departmentId, title, slug, description, courseCode, displayOrder } = body;

  if (!departmentId || typeof departmentId !== "string" || !departmentId.trim()) {
    return { error: "يرجى تحديد الكلية أو القسم التابع له المساق الدراسي.", status: 400 };
  }
  if (!title || typeof title !== "string" || !title.trim()) {
    return { error: "يرجى إدخال اسم المساق بالعربية.", status: 400 };
  }
  if (!slug || typeof slug !== "string" || !slug.trim()) {
    return { error: "يرجى إدخال المعرف اللاتيني للمساق (slug).", status: 400 };
  }

  const cleanedSlug = cleanCourseSlug(slug);
  if (!cleanedSlug) {
    return {
      error: "المعرف اللاتيني (slug) غير صالح. يجب أن يحتوي على أحرف إنجليزية وأرقام وشرطات فقط.",
      status: 400,
    };
  }

  return {
    data: {
      departmentId: departmentId.trim(),
      title: title.trim(),
      cleanedSlug,
      courseCode: typeof courseCode === "string" && courseCode.trim() ? courseCode.trim() : null,
      description: typeof description === "string" && description.trim() ? description.trim() : null,
      displayOrder:
        typeof displayOrder === "number" && !Number.isNaN(displayOrder) ? displayOrder : 0,
    },
  };
}

/**
 * POST /api/admin/courses
 *
 * Secure endpoint for administrators to create a new course directly from the
 * Admin Resource Manager without requiring manual SQL queries in Supabase.
 */
export async function POST(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json(
      { error: "غير مصرح لك بإجراء هذه العملية. يرجى التأكد من صلاحيات المشرف." },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const parsed = validateCoursePayload(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: parsed.status });
    }

    const { departmentId, title, cleanedSlug, courseCode, description, displayOrder } = parsed.data;
    const supabase = createAdminClient();

    // Verify department exists
    const { data: dept, error: deptError } = await supabase
      .from("departments")
      .select("id, name")
      .eq("id", departmentId)
      .maybeSingle();

    if (deptError || !dept) {
      return NextResponse.json(
        { error: "القسم المحدد غير موجود في قاعدة البيانات." },
        { status: 404 }
      );
    }

    const { data: newCourse, error: insertError } = await supabase
      .from("courses")
      .insert({
        department_id: departmentId,
        title,
        slug: cleanedSlug,
        description,
        course_code: courseCode,
        display_order: displayOrder,
      })
      .select(`
        id,
        department_id,
        title,
        slug,
        course_code,
        description,
        display_order,
        department:departments (name)
      `)
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        return NextResponse.json(
          {
            error: `المعرف اللاتيني "${cleanedSlug}" مسجل مسبقاً لمساق آخر في قسم "${dept.name}". يرجى اختيار slug مختلف.`,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: `فشل إنشاء المساق في قاعدة البيانات: ${insertError.message}` },
        { status: 500 }
      );
    }

    revalidatePath("/");
    revalidatePath(`/courses/${newCourse.slug}`);

    return NextResponse.json({
      success: true,
      course: newCourse,
      message: `تم إنشاء مساق "${newCourse.title}" بنجاح! أصبح جاهزاً الآن لرفع الملخصات والكويزات.`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "حدث خطأ غير متوقع أثناء معالجة طلب إنشاء المساق.",
      },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin/courses
 *
 * Updates an existing course's department assignment, title, slug, code, description, or display order.
 * Revalidates homepage & course pages immediately so moved courses (e.g. Requirements -> Electives) reflect live.
 */
export async function PATCH(request: Request) {
  if (!isAdminRequest(request)) {
    return NextResponse.json(
      { error: "غير مصرح لك بإجراء هذه العملية. يرجى التأكد من صلاحيات المشرف." },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim() : "";

    if (!id) {
      return NextResponse.json({ error: "معرف المساق (id) مفقود." }, { status: 400 });
    }

    const parsed = validateCoursePayload(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: parsed.status });
    }

    const { departmentId, title, cleanedSlug, courseCode, description, displayOrder } = parsed.data;
    const supabase = createAdminClient();

    const [{ data: existingCourse }, { data: dept, error: deptError }] = await Promise.all([
      supabase.from("courses").select("id, slug").eq("id", id).maybeSingle(),
      supabase.from("departments").select("id, name").eq("id", departmentId).maybeSingle(),
    ]);

    if (!existingCourse) {
      return NextResponse.json({ error: "المساق المطلوب تعديله غير موجود." }, { status: 404 });
    }
    if (deptError || !dept) {
      return NextResponse.json(
        { error: "القسم المحدد غير موجود في قاعدة البيانات." },
        { status: 404 }
      );
    }

    const { data: updatedCourse, error: updateError } = await supabase
      .from("courses")
      .update({
        department_id: departmentId,
        title,
        slug: cleanedSlug,
        description,
        course_code: courseCode,
        display_order: displayOrder,
      })
      .eq("id", id)
      .select(`
        id,
        department_id,
        title,
        slug,
        course_code,
        description,
        display_order,
        department:departments (name)
      `)
      .single();

    if (updateError) {
      if (updateError.code === "23505") {
        return NextResponse.json(
          {
            error: `المعرف اللاتيني "${cleanedSlug}" مسجل مسبقاً لمساق آخر في قسم "${dept.name}". يرجى اختيار slug مختلف.`,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: `فشل تحديث المساق في قاعدة البيانات: ${updateError.message}` },
        { status: 500 }
      );
    }

    revalidatePath("/");
    revalidatePath(`/courses/${existingCourse.slug}`);
    if (updatedCourse.slug !== existingCourse.slug) {
      revalidatePath(`/courses/${updatedCourse.slug}`);
    }

    return NextResponse.json({
      success: true,
      course: updatedCourse,
      message: `تم تحديث مساق "${updatedCourse.title}" بنجاح!`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "حدث خطأ غير متوقع أثناء معالجة طلب تحديث المساق.",
      },
      { status: 500 }
    );
  }
}
