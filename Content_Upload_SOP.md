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

3. Generate 1:1 Synced Question Bank PDF:
   - Using HTML → A4 PDF, build a clean, student-readable practice question bank PDF directly from the finalized JSON (exact same questions, 4 options, checked/highlighted correct answers, and explanations).
   - Include a Page 1 overview table of question counts by chapter/module, keep every question card intact without splitting across pages, and support proper RTL/LTR formatting.

# SYSTEM CONTEXT & PROJECT ONBOARDING: University Study Platform Pipeline

## 1. Who I Am & What We Are Building

I am building and maintaining an online university student resource-sharing platform. Rather than sharing raw, fragmented lecture slides or messy screenshots of past online exams (Moodle / MS Forms / e-learning portals), I use a standardized pipeline to turn raw course files into three polished student resources:

1. **Interactive Platform Quizzes (`JSON`)**: Standardized JSON files that my platform's quiz engine ingests directly.
2. **Synced Printable Question Bank Study Files (`PDF`)**: Clean, well-formatted A4 PDF study banks containing the exact same questions, 4 options, marked correct answers (`✓`), and concise explanations as the JSON file.
3. **Exam Survival Guide Summaries (`HTML`)**: Self-contained, 80/20 high-yield HTML study guides (Midterm or Final) that are both **mobile-first (zero horizontal scrolling on phones)** and **A4 print-ready**.

In this chat, I will upload course materials (lecture slides, lab sheets, or PDFs/screenshots of past exams) for one or more subjects and ask you to run one or more of the workflows below.

---

## 2. Core Workflows & Technical Standards

### WORKFLOW 1: Past-Exam Extraction & Question Bank Generation (`JSON` + `1:1 PDF`)

When I share past exam screenshot compilations or lecture/lab PDFs and ask for a question bank or quiz:

#### A. Extraction & Question Engineering Rules

- **Source Modes**:
  - **Past Exam Screenshots Mode**: Extract every readable question from the screenshots, deduplicate repeated screenshots, discard unreadable/garbled items, verify the correct answer scientifically (note if a student's selected radio button in a screenshot was wrong), and write a brief, clear explanation for why the correct answer is right.
  - **Lecture / Lab Material Mode**: Generate high-yield exam-style questions (definitions, edge cases, code/packet traces, and calculations) covering all attached files. If I ask for both a full bank and a curated high-value bank (e.g., top 30–40 questions), provide both.
- **Strict 4-Option Rule**:
  - Every question MUST have **exactly 4 unique options**.
  - **No letter prefixes** inside option strings (do NOT write `"A) ..."` or `"أ. ..."`).
  - **NEVER use `"All of the above"` / `"جميع ما ذكر"` or `"None of the above"` / `"لا شيء مما ذكر"`**. If an original exam question is True/False, has 2–3 options, or uses "All/None of the above", reframe the question stem or rewrite the distractor options into 4 concrete, mutually exclusive choices while testing the exact same concept.
- **Balanced Distribution**:
  - `correctIndex` (`0, 1, 2, 3`): Distribute evenly (~25% each) across the bank so the correct answer isn't always index `0` or `1`.
  - `difficulty`: Calibrate across `"easy"` (~35%), `"medium"` (~40%), and `"hard"` (~25%).
- **Formatting & Language**:
  - Plain text + Unicode symbols (`∀, ¬, ∧, ∨, →, ≤, ≥, ≠, x², √`) only — **never use LaTeX (`$...$`)** inside JSON strings.
  - **Language loyalty**: If the course material is in Arabic, write everything in clear academic Arabic. If the course material is in English (IT, CS, Math, Engineering), write questions, options, and explanations in English (adding brief Arabic translations in parentheses only for tough conceptual terms where helpful).

#### B. Required JSON Schema (`[course_name]_exam_bank.json`)

```json
{
  "version": 1,
  "sourceTitle": "[Course Name — Resource Title]",
  "questions": [
    {
      "chapter": "[Module / Chapter Name]",
      "topic": "[Specific Concept]",
      "difficulty": "easy | medium | hard",
      "tags": ["tag1", "tag2"],
      "question": "Clear question stem...",
      "options": [
        "Option 0 text",
        "Option 1 text",
        "Option 2 text",
        "Option 3 text"
      ],
      "correctIndex": 0,
      "explanation": "Concise explanation of why the correct option is right and why common traps fail."
    }
  ]
}
```
