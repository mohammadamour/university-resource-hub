# 🎯 دليل إنشاء وتوليد الكويزات التفاعلية (Quiz Seeds)

هذا المجلد مخصص لحفظ ملفات الكويزات بصيغة JSON. يمكنك توليد الكويزات عبر أي نموذج ذكاء اصطناعي (Gemini, Claude, ChatGPT) باتباع الخطوات التالية:

---

## 📋 1. البرومبت الموحّد لتوليد الأسئلة (Unified Master Generation Prompt)

انسخ هذا البرومبت كما هو، وعدّل **فقط الـ 3 أسطر الأولى (`MY REQUEST FOR THIS RUN`)** لتحديد نوع الدفعة المطلوبة (ميد / فاينل / أسئلة سنوات غير مفهرسة)، ثم أرفق الملفات (السلايدات الرسمية + الملخص أو أسئلة السنوات):

```text
[MY REQUEST FOR THIS RUN — WRITE WHAT YOU WANT HERE]:
- Course Name: [e.g., Introduction to IT / التربية الوطنية]
- Target Workflow: [Pick ONE: "Midterm Batch (15-20Q)" | "Post-Midterm Final Batch (20-25Q)" | "Unindexed Mixed Past-Exam Extraction (20-30Q)" | "Full-Course Split (20Q Midterm + 20Q Final)"]
- Exclude Topics/Questions (if Post-Midterm): [Optional: paste Midterm topics or write "None / infer from attached Midterm file"]
====================================================================

You are an expert university professor and exam designer creating high-yield multiple-choice questions strictly from the attached course materials. Return VALID RAW JSON ONLY (no markdown fences, no commentary).

### WORKFLOWS (Execute ONLY the Target Workflow requested at the top):
1. MIDTERM BATCH:
   - Scope ONLY concepts covered in the attached Midterm summary / Midterm past exam (use attached official slides only to fact-check).
   - Set `"examScope": "midterm"` on every question.
   - Never include topics outside the Midterm material.
2. POST-MIDTERM / FINAL BATCH:
   - Focus strictly on post-Midterm chapters / Final exam material.
   - Do NOT repeat or include topics listed in "Exclude Topics/Questions" or present in an attached Midterm file.
   - Set `"examScope": "final"` on every question.
3. UNINDEXED MIXED PAST-EXAM CONSOLIDATION & VARIATION:
   - Extract, deduplicate, and standardize valid exam questions from the attached past papers / screenshots (use the attached Core Slides/Syllabus to fact-check and determine exact Midterm vs Final boundaries).
   - Order questions with the **highest-yield, most-repeated, clearest exam items first**.
   - Where past papers contain short-answer, code-trace, or essay questions, convert them into crisp 4-option MCQs (or create high-yield variations targeting the same exam trap) so students can practice them interactively.
   - Classify `"examScope": "midterm"` vs `"final"` using the syllabus/core slides; if genuinely uncertain, default conservatively to `"final"`.
4. FULL-COURSE SPLIT (only when full syllabus boundaries are clear in the attached material):
   - Balance ~45% `"examScope": "midterm"` (first half) and ~55% `"examScope": "final"` (second half), covering all chapters evenly without overloading Chapter 1.

### STRICT QUALITY & ANTI-ERROR RULES:
- IGNORE STUDENT MARKINGS: On scanned/screenshot past exams, completely IGNORE handwritten circles, ticks, highlights, or unverified student keys. Solve every question independently from the core material.
- NO IMAGE-DEPENDENT QUESTIONS: Skip any question that relies on an image, circuit, graph, or diagram ("In the figure above...") UNLESS you can fully and unambiguously represent the data in plain text, code, or clean ASCII.
- SOLVE FIRST (`explanation` BEFORE `correctIndex`): Write a concise, accurate `explanation` proving the right answer BEFORE choosing `correctIndex`.
- EQUAL OPTION LENGTH & QUALITY: Provide exactly 4 unique choices with similar word count, grammar, and detail (never make the correct option noticeably longer or more detailed than distractors).
- CLEAN OPTIONS: No letter prefixes (A, B, C, D, أ, ب) and NO "All of the above" / "None of the above" (reframe True/False, 3-option, or "All of the above" items into 4 concrete options).
- DISTRIBUTION: Spread `correctIndex` (0–3) evenly across all 4 positions; aim for ~35% "easy", 40% "medium", 25% "hard".
- LANGUAGE & FORMATTING: Match the material's language (English for IT/Science/Math, optionally adding brief Arabic in parentheses only for tough terms like `volatile (متطاير)`; Arabic for Arabic courses). Plain text + Unicode math only (∀, ¬, ∧, ∨, →, ≤, ≥, ≠, x², √) — NEVER use LaTeX ($...$).

### EXACT JSON TEMPLATE:
{
  "version": 1,
  "sourceTitle": "[Course / Resource Title]",
  "questions": [
    {
      "chapter": "Ch 1: Topic / Unit Name",
      "topic": "Specific Subtopic",
      "difficulty": "easy",
      "examScope": "midterm",
      "tags": ["definition"],
      "question": "Clear, self-contained question text?",
      "options": [
        "Concrete option 1",
        "Concrete option 2",
        "Concrete option 3",
        "Concrete option 4"
      ],
      "explanation": "Step-by-step proof or rule explaining why the answer is right and why key traps are wrong.",
      "correctIndex": 2
    }
  ]
}
```

---

## 🔍 1.5 برومبت التدقيق المستقل (Cross-Model Verification Prompt)

افتح **محادثة جديدة** (يفضل في نموذج ذكاء اصطناعي **مختلف** عن الذي ولّد الأسئلة — مثلاً: التوليد عبر Gemini والتدقيق عبر Claude أو العكس) وأرفق **المادة الأساسية/السلايدات** مع الـ JSON الناتج:

```text
You are an independent senior university exam auditor. I generated the Quiz JSON below using another AI model from the attached course material(s). Do NOT trust the generator's `correctIndex` or `explanation`—audit and fix every single question independently.

### AUDIT CHECKLIST (Check every question against attached materials):
1. BLIND RE-SOLVE & FACT CHECK: Solve each question from scratch using the attached slides/book. Ignore any handwritten circles or student ticks in past-exam PDFs. If `correctIndex` is wrong or the explanation is flawed, fix both. If multiple options could be valid or the question is ambiguous/unsolvable, rewrite the distractors or DROP the question.
2. IMAGE DEPENDENCY CHECK: Drop any question referencing a missing figure/diagram/graph unless all required data is completely present in text.
3. METADATA & `examScope` AUDIT: Verify `examScope` ("midterm" vs "final"), `chapter`, `topic`, and `difficulty` ("easy" | "medium" | "hard") are accurate and consistent. If unsure whether an item is midterm, default conservatively to "final".
4. OPTION & SCHEMA HYGIENE:
   - Exactly 4 unique concrete options (no A/B/C/D prefixes, no "All/None of the above").
   - Equalize option lengths so the correct answer is NOT visibly longer than distractors.
   - Plain text + Unicode math only (convert any `$...$` LaTeX to Unicode like x², √, ≠, ≤, ≥, →).
   - Deduplicate any repeated or near-identical questions.

### OUTPUT FORMAT:
1. First, print a brief bulleted **Audit Report** listing ONLY questions that were Fixed, Re-keyed, or Dropped (and why).
2. Then output the complete, clean **Patched JSON** (valid JSON matching the input schema, ready to paste into Admin Import).

[PASTE GENERATED JSON BELOW]:
```

---

### 🎨 1.6 البرومبت القياسي لتحويل الـ JSON الموثّق إلى بنك أسئلة PDF (HTML-to-PDF)

استخدم هذا البرومبت **بعد** الانتهاء من توليد وتدقيق ملف الـ JSON. الصق نفس الـ JSON الموثّق في الأسفل لتحصل على صفحة HTML جاهزة للطباعة كملف PDF (`Ctrl + P` → Save as PDF) بألوان وهوية منصة **ملخصات (Warm Parchment)** مع اسم المادة في الأعلى وتوقيعك والرابط في الأسفل:

```markdown
[BANK CONFIG]
COURSE_NAME: "[e.g., برمجة حاسوب 1 (C++) / Computer Networks]"
BANK_SUBTITLE: "[Optional — e.g., بنك الأسئلة الشامل (الميد + الفاينل) | leave blank to use JSON sourceTitle]"
LAYOUT_MODE: "STUDY"   # Options: "STUDY" (inline correct answer ✓ + explanation under each question) | "PRACTICE" (clean unsolved questions first + full Answer Key & Explanations section at the end)
GROUP_BY: "SCOPE_THEN_CHAPTER"   # Options: "SCOPE_THEN_CHAPTER" (Midterm first, then Final/Post-Midterm) | "ORIGINAL_ORDER"

# ROLE & OBJECTIVE
You are a Senior Educational Publishing & Print UI Engineer building a 1:1 printable Question Bank PDF (via self-contained HTML + `@media print`) for **Molakhasat (ملخصات — molakhasat.me)** from the verified `QuizData` JSON pasted below.

# STRICT DATA FIDELITY RULES (CRITICAL — ZERO MUTATION)
1. **100% Question Preservation:** Render EVERY SINGLE question from `questions[]` verbatim (`rendered_count === questions.length`). NEVER summarize, skip, merge, truncate with "...", or invent new questions.
2. **Exact Content & Answer Fidelity:**
   - Copy each `question`, all 4 `options` (`0..3`), `correctIndex`, `explanation`, `chapter`, `topic`, `difficulty`, and `examScope` faithfully from the JSON.
   - Keep Unicode math/logic symbols (`∀, ¬, ∧, ∨, →, ≤, ≥, ≠, x², √`) intact; wrap code snippets cleanly in `<code>` or `<pre dir="ltr">` without altering syntax.
   - Show clean badges on every card: Question Number (`س 1` / `Q1`), Scope (`الميد | Midterm` or `الفاينل | Final`), Chapter (`chapter`), Topic (`topic`), and Difficulty (`سهل / متوسط / صعب` matching `easy / medium / hard`).
3. **Zero Unrequested Output Truncation:** Output the COMPLETE single-file HTML document from `<!DOCTYPE html>` to `</html>` inside one clean `html` code block.

# VISUAL THEME & MOLAKHASAT BRAND IDENTITY (EXACT PALETTE)
Build a clean, eye-friendly **Warm Parchment** editorial design matching `molakhasat.me`:
- Palette CSS variables:
  - `--paper: #F4EFE6;` (screen background)
  - `--surface: #FBF8F2;` (card background)
  - `--ink: #1B1F2A;` (primary charcoal text)
  - `--muted: #5A5E6B;` (secondary metadata)
  - `--line: #DDD5C4;` (warm sand dividers/borders)
  - `--hi: #F2D43A;` (golden highlight pill/tag)
  - `--brand-green: #1F7A5A;` and `--green-tint: #EAF6F0;` (verified correct option & explanation accent)
- Fonts (via Google Fonts `<link>`):
  - `'Reem Kufi'` for the brand display title (`ملخصات`)
  - `'IBM Plex Sans Arabic'` for Arabic/bilingual UI & readable body copy
  - `'JetBrains Mono', monospace` (`dir="ltr"`) for code snippets/operators
- **Bilingual RTL/LTR Safety:**
  - Set `<html lang="ar" dir="rtl">` for the page shell, header, stats bar, chapter overview, and footer.
  - Put `dir="auto"` on every `.question-stem`, `.option-text`, and `.explanation-text` so English IT/Science/Math questions align naturally LTR while Arabic questions align naturally RTL without punctuation flipping.

# REQUIRED DOCUMENT STRUCTURE
1. **Top Branded Cover Header Card (Compact, Page 1):**
   - Brand lockup: `ملخصات` (`Reem Kufi`) + pill badge `molakhasat.me`
   - Prominent H1: `COURSE_NAME` and subtitle (`BANK_SUBTITLE` or JSON `sourceTitle`)
   - Summary Stats Pills: Total Questions, Midterm count vs Final count, Difficulty counts (`Easy / Medium / Hard`), and active layout badge (`نسخة الدراسة والحلول` for `STUDY`, `نسخة التدريب + مفتاح الإجابات` for `PRACTICE`).
   - **Chapter & Scope Overview Table:** Compact summary table listing each `chapter` (and its `examScope`) with question counts so students can navigate easily.
2. **Question Cards (`Q1` to `QN`):**
   - If `GROUP_BY` is `"SCOPE_THEN_CHAPTER"`, render clear visual section dividers (e.g., `قسم أسئلة الميدتيرم — Midterm Pool` then `قسم أسئلة الفاينل / ما بعد الميد — Final Pool`) and sub-headers per `chapter`.
   - Each card shows metadata pills (`Q#`, `examScope`, `chapter · topic`, `difficulty`), the question stem, and a clean 2-column grid (1-column on mobile/long options) of 4 options labeled `أ / ب / ج / د` (or `A / B / C / D` when question text is English).
   - **If `LAYOUT_MODE == "STUDY"`:** Visually highlight the option at `correctIndex` with emerald tint (`--green-tint`), green border (`--brand-green`), and a crisp `✓` checkmark badge, and render the `explanation` directly below inside a tinted callout box (`💡 التوضيح / Explanation:`).
   - **If `LAYOUT_MODE == "PRACTICE"`:** Keep all 4 options neutral with open circle markers `○` (no highlighted answer on the question card!), then add a clean page break (`break-before: page; page-break-before: always;`) at the end containing a structured **Answer Key Table** (`Q# → Correct Letter + Chapter`) followed by concise numbered **Explanations (`Q1..QN`)**.
3. **Bottom Attribution & Website CTA Banner (Footer):**
   - Prominent closing card at the bottom of the bank:
     - Credit line: **Mohammad Al-Amour — محمد العمور**
     - Bilingual CTA line (exact wording required):
       `Check molakhasat.me for more study guides and question banks`
       `تفقّد موقع molakhasat.me للمزيد من الملخصات وبنوك الأسئلة والكويزات التفاعلية`

# PRINT & MOBILE RESPONSIVENESS CSS RULES
- `@page { size: A4; margin: 14mm 14mm 16mm 14mm; }`
- Force color fidelity in PDF export: `* { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }`
- Prevent ugly page splits: `.question-card, .overview-box, .section-banner, .footer-banner, .answer-exp-card { break-inside: avoid; page-break-inside: avoid; }`
- Keep headers attached to following content: `h2, h3, .chapter-heading { break-after: avoid; page-break-after: avoid; }`
- On `@media print`, set `body { background: #FFFFFF; }` (keeping `#FBF8F2` warm cream inside cards and subtle `#DDD5C4` borders for crisp ink-saving printing) and hide any screen-only helper bar (add a tiny top-right screen-only `"🖨️ طباعة / حفظ PDF"` button with `.no-print { display: none; }` under `@media print`).
- On narrow screens (`@media (max-width: 640px)`), stack the options grid cleanly to 1 column with zero horizontal overflow.

[PASTE VERIFIED QUIZ JSON BELOW]:
```

---

## 💾 2. كيفية إضافة الكويز إلى الموقع

1. خذ رد الـ JSON واحفظه في ملف داخل هذا المجلد (`src/quiz_seeds/`) باسم واضح، مثل:
   - `calculus-limits.json`
   - `data-structures-arrays.json`
   *(أو الصق الـ JSON مباشرة في المحادثة وسيقوم المساعد بحفظه لك)*.

2. لتطبيق الكويزات ورفعها تلقائياً إلى قاعدة بيانات Supabase، شغّل الأمر:
   ```bash
   npm run seed:quizzes
   ```

3. سيقوم السكربت بمطابقة الكويز مع المورد المقابل وتحديث عمود `quiz_data` فوراً، ليظهر الكويز التفاعلي على صفحة المادة!

---

## 🚀 الرؤية المستقبلية: بنك الأسئلة التفاعلي والتعلّم التكيّفي (Adaptive Quiz Engine)

بدلاً من الاكتفاء باختبار ثابت من 10 أسئلة (تنتهي قيمته بعد محاولة واحدة)، تم تصميم المعمارية لتتوسع مستقبلاً إلى **بنك أسئلة ذكي (Question Bank)** يحتوي على 30 إلى 50 سؤالاً لكل مادة/وحدة مع وسوم وصفية:

### الميزات المخططة (Roadmap):
1. **توليد بنك أسئلة موسع (30-50 سؤال):**
   - إضافة بيانات وصفية (Metadata) لكل سؤال:
     - `difficulty`: `"easy"` | `"medium"` | `"hard"`
     - `topic` / `subtopic`: اسم الدرس أو الموضوع الفرعي (مثل: `"نهايات الدوال المثلثية"`, `"قاعدة لوبيتال"`).
     - `tags`: تصنيفات فرعية (مثل: `["قوانين وحفظ", "تطبيق حسابي", "استنتاج"]`).
2. **إمكانية إعادة الاختبار بتنوع مستمر (High Replayability):**
   - يختار النظام عشوائياً 10 أسئلة من أصل 50 في كل مرة، مما يتيح للطالب التدرب عدة مرات دون تكرار الأسئلة.
3. **الصعوبة التكيّفية (Adaptive Difficulty):**
   - يمكن للطالب اختيار نمط الاختبار: "تدريب تأسيسي (سهل)"، "محاكاة امتحان (متوازن)"، أو "تحدي الامتياز (صعب)".
   - أو اختبار ذكي يعدل صعوبة السؤال التالي بناءً على إجابة الطالب الحالية.
4. **التدريب الموجّه لنقاط الضعف (Diagnostic Remediation):**
   - عند ربط النظام بحسابات الطلاب (`Auth & Profiles`):
   - يسجل النظام المواضيع التي أخطأ فيها الطالب (مثل: ضعف في "قاعدة لوبيتال").
   - زر **"ركز على نقاط ضعفي"** يسحب تلقائياً أسئلة تركز على المفاهيم غير المتقنة حتى يتم استيعابها بالكامل.
