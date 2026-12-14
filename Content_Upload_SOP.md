# 📋 Content Curation & Upload SOP

A lean, zero-friction protocol for seeding high-yield university materials, generating aesthetic PDFs, and verifying AI quizzes.

---

## 🎯 1. Definition of "Course Done" (Midterm Season MVP)

A course is considered **DONE** and ready for students when it has:

1. **Tier 1 (Core Shelf):** 1x Midterm Gold Summary (with AI Quiz) + 1x Solved Past Midterm Bank.
2. **Tier 2 (Archive Drawer):** 1x Merged Official Slides/Textbook (Midterm Scope only: Ch 1–X).
3. **Tier 3 (Toolkit Grid):** 1x Curated YouTube Playlist link (Best Arabic lecturer/channel).

_Do NOT waste time on Final exam materials right now. Win Midterm season first._

---

## ⚡ 2. The 4-Step Upload Workflow

```
[1. Select] ➔ [2. Generate Aesthetic PDF] ➔ [3. Ingest via Admin] ➔ [4. 3-Min Audit]
```

1. **Select Scope:** Focus strictly on Midterm chapters (e.g., Chapters 1–5).
2. **Generate Aesthetic PDF:** Use Prompt 1 below in Claude. It generates a self-contained HTML document. Open it in Chrome/Edge, press **`Ctrl + P`** ➔ **Save as PDF**. Clean vector styling in 5 seconds.
3. **Admin Ingest (`/admin/resources`):**
   - **Tier 1 (`is_featured: true`):** The primary Midterm Summary & Past Exam sheets.
   - **Tier 2 (`is_featured: false`):** The Merged Slides & individual chapter slides.
   - Title standard: `[Topic / Scope] | [Description]` (e.g., `فصول الميد (1-5) | السلايدات الرسمية المعتمَدة`).
4. **3-Minute Sanity Gate:**
   - Check TOC / Chapter alignment (30s).
   - Spot-check 1 complex formula or code block (60s).
   - Audit the generated quiz using Prompt 2 below (60s).

---

## 🧠 3. Master AI Summary Prompt (HTML-to-PDF Engine)

> Attach your raw slides or lecture notes to Claude/GPT and prepend this prompt. It autonomously selects the best structural archetype for the subject and outputs a single-file, beautifully styled HTML page ready for 1-click PDF export via **`Ctrl + P`**.

```text
You are an expert university professor and senior academic tutor preparing an ultra-focused, visually stunning "Midterm Exam Survival Guide" for university students.

Analyze the attached lecture materials and output the summary as a SINGLE, SELF-CONTAINED HTML DOCUMENT with embedded CSS, fully styled and optimized for printing to PDF (@media print).

### 1. THE PARETO PRINCIPLE (80/20 RULE):
- Do NOT produce a dense textbook. Focus exclusively on the vital 20% of concepts, formulas, code patterns, and theorems that drive 80% of exam grades.
- Eliminate historical filler, long-winded introductions, and redundant commentary.

### 2. ADAPTIVE DOCUMENT STRUCTURE:
Autonomously analyze the subject matter and select the optimal structure that best fits the material:
- For Code/Programming Courses (e.g., C++, OOP, Python): Emphasize syntax cheat sheets, execution flow, edge cases (pointers, nulls, indexing), and annotated code blocks with line-by-line breakdown.
- For Math/Theoretical Courses (e.g., Calculus, Discrete Math, Linear Algebra): Emphasize formula reference cards, step-by-step calculation ladders, theorems, and counter-example proofs.
- For Systems/Conceptual Courses (e.g., Networks, Security, OS, Database): Emphasize high-density comparison tables, architectural diagrams, mental models, and component hierarchies.

Regardless of the course type, you MUST always include:
- Visual Callouts for "Exam Traps & Common Pitfalls" (فخاخ الامتحان): Explicitly call out tricky questions, syntax traps, and common calculation mistakes professors love to test in multiple-choice exams.
- High-Yield Solved Examples: Realistic exam-level problems solved with clear step-by-step logic.
- Bilingual Terminology Glossary (at the end): A clean 3-column table bridging English and Arabic:
  | English Term | المصطلح بالعربية | الشرح المبسط (Conceptual Meaning) |

### 3. EXECUTIVE-TIER VISUAL STYLING (Embedded CSS):
The HTML must look modern, elegant, and professional when exported to PDF. Include clean internal CSS:
- Typography: Import and use Google Font 'Cairo' or 'Tajawal' with dir="rtl" on body. Set crisp line-height (1.6) and high-contrast color scheme (dark slate text on clean off-white background).
- Language Convention: Explanations in academic Arabic; all code, technical terms, math notation, and symbols strictly preserved in English.
- Callout Cards: Modern rounded cards (border-radius: 12px) with subtle background tints and colored left/right accent borders:
  * Amber/Red callout for Exam Traps (⚠️ فخ امتحاني).
  * Emerald/Blue callout for Golden Rules & Theorems (💡 قاعدة ذهبية).
  * Slate/Dark callout with monospace font for Code Blocks (💻 مثال برمجي).
- Tables: Minimalist modern borders, styled header with subtle background, alternating row shading.
- Print Formatting: Include @media print rules with @page { margin: 15mm; size: A4; } and page-break-inside: avoid on cards and tables so sections don't get awkwardly split across pages.

Return ONLY the complete raw HTML code starting with <!DOCTYPE html>.
```

---

## 🔍 4. Cross-Model Blind Verification Prompt (Fresh Chat / Second Model)

> Open a **fresh chat** in a **different model** (e.g., generate with Gemini, verify with Claude — or vice versa), attach the **Core Slides/Book**, and paste the generated JSON.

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

## 🎯 5. Unified AI Quiz Generation Prompt (All Workflows in One Prompt)

> Copy the full prompt below, edit **only the top 3-line `[MY REQUEST FOR THIS RUN]` block**, and attach your PDFs/slides/past exams. Paste the resulting JSON into the **Admin Import Drawer (`📥`)** or save it in [`src/quiz_seeds/`](file:///c:/Users/somet/Downloads/Coding/university%20resource%20hub/src/quiz_seeds/).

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
3. UNINDEXED MIXED PAST-EXAM EXTRACTION:
   - Extract, deduplicate, and standardize valid exam questions from the attached past papers / screenshots (use slides/summary to fact-check).
   - ONLY set `"examScope": "midterm"` if the exam page/header explicitly states Midterm; otherwise set `"examScope": "final"` (never guess a Midterm cutoff).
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

## 🎨 6. Prompt: Stylized Question Bank HTML-to-PDF (From Verified JSON)

Use this prompt **after** you have finished generating and cross-model verifying your Quiz JSON (§5 + §4). Paste the verified JSON directly at the bottom. It outputs a single self-contained, A4 print-ready HTML file (`Ctrl + P` → Save as PDF) styled in **Molakhasat's Warm Parchment theme** with full branding.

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
- Prevent ugly page splits: `.question-card, .overview-box, .section-banner, .footer-banner, .answer-exp-card { break-inside: avoid; page-break-inside: avoid; }` (if a card contains a long code trace that exceeds half a page, allow it to flow cleanly rather than clip).
- Keep headers attached to following content: `h2, h3, .chapter-heading { break-after: avoid; page-break-after: avoid; }`
- Keep borders, `✓` badges, and correct-answer highlights clearly legible in grayscale / B&W printing even when browser background graphics are disabled (do not rely on color alone).
- On `@media print`, set `body { background: #FFFFFF; }` (keeping `#FBF8F2` warm cream inside cards and subtle `#DDD5C4` borders for crisp ink-saving printing) and hide any screen-only helper bar (add a tiny top-right screen-only `"🖨️ طباعة / حفظ PDF"` button with `.no-print { display: none; }` under `@media print`).
- On narrow screens (`@media (max-width: 640px)`), stack the options grid cleanly to 1 column with zero horizontal overflow.

[PASTE VERIFIED QUIZ JSON BELOW]:
```
