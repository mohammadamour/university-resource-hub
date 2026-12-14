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

## 🔍 4. Quick Quiz Verification Prompt (Copy-Paste to Claude/GPT)

> Use this when checking generated quizzes from Molakhasat's AI quiz generator, or click `[🧠 نسخ برومبت تدقيق]` inside the Admin Edit Modal.

```text
We auto-generate multiple-choice practice quizzes for university students using an LLM. Below is a question bank consisting of question stems, options, the flagged correct answer, and explanations.

Please audit this batch for accuracy and fairness:
1. Scientific & Logical Correctness: Are any formulas, code outputs, calculations, or statements mathematically/factually wrong?
2. Answer Key Integrity: Is the option marked as [✓ CORRECT] 100% indisputably correct? Are any distractors accidentally valid?
3. Coverage & Blindspots: Is there an obvious skew (e.g., all questions from Chapter 1 while Chapters 3-4 are neglected)?
4. Actionable Fix: If a question is defective, state its number and provide the corrected question, options, or answer key.

---
[PASTE QUESTIONS / EXPORTED JSON HERE]
```

---

## 🎯 5. Standardized AI Quiz Generation Prompt

> Use this standardized prompt with **Claude, ChatGPT, or Gemini** when generating quiz banks from lecture slides, summaries, or past exams. Paste the resulting JSON directly into the **Admin Import Drawer (`📥`)** or save it in [`src/quiz_seeds/`](file:///c:/Users/somet/Downloads/Coding/university%20resource%20hub/src/quiz_seeds/).

```text
Generate [30-40] high-yield multiple-choice questions strictly from the attached material. Return valid JSON only (no markdown fences, no intro text).

Rules:
- Coverage & `examScope`: Cover all chapters evenly—do NOT overload Chapter 1. Tag EVERY question with "examScope": "midterm" (Midterm chapters / first half of course) or "examScope": "final" (Post-Midterm chapters / second half of course).
  * If the attached material covers the full course, aim for ~40-45% "midterm" and ~55-60% "final" so Final exam simulations are representative.
  * If the attached material is strictly Midterm or strictly Post-Midterm, tag all questions accordingly.
- Language loyalty: Match the source material's language (English for IT/Science/Math; Arabic for Arabic courses). For English materials, keep exam phrasing in English and optionally add a short Arabic translation in parentheses only for tough terms, e.g. `volatile (متطاير)`.
- `options`: Exactly 4 unique choices. No "All/None of the above", no letter prefixes (A, B, C, D).
- `correctIndex`: 0-based integer (0–3), distributed evenly across 0, 1, 2, 3.
- `difficulty`: ~35% "easy", 40% "medium", 25% "hard".
- Formatting: Plain text + Unicode math (∀, ¬, ∧, ∨, →, ≤, ≥, ≠, x², √). Never use LaTeX ($...$).

JSON template:
{
  "version": 1,
  "sourceTitle": "[Course / Resource Title]",
  "questions": [
    {
      "chapter": "Ch 1: Information Technology, the Internet, and You",
      "topic": "Software Purpose",
      "difficulty": "easy",
      "examScope": "midterm",
      "tags": ["definition"],
      "question": "What is the purpose of software?",
      "options": [
        "To store data permanently",
        "To connect computers to the Internet",
        "To convert data into information",
        "To display information on a monitor"
      ],
      "correctIndex": 2,
      "explanation": "Software processes raw data into useful information."
    }
  ]
}
```

prompt for question extraction from screenshots and generation of pdf:
I'm uploading [screenshots / exam PDFs / course & lab PDFs] for [Course Name]. Run my 3-step Question Bank & Quiz JSON pipeline:

1. Extract & Deduplicate:
   - Extract all valid, high-value questions from the uploaded materials.
   - Remove duplicates, garbled/unclear captures, and non-question screens. If multiple batches or lecture + lab files are provided, merge them into one deduplicated bank.

2. Standardize to Quiz JSON:
   - Use this exact schema:
     {
     "version": 1,
     "sourceTitle": "[Course / Resource Title]",
     "questions": [
     {
     "chapter": "...",
     "topic": "...",
     "difficulty": "easy | medium | hard",
     "examScope": "midterm | final",
     "tags": ["..."],
     "question": "...",
     "options": ["...", "...", "...", "..."],
     "correctIndex": 0,
     "explanation": "..."
     }
     ]
     }
   - Scope Tagging: Set "examScope": "midterm" for Midterm chapters (first half) and "examScope": "final" for Post-Midterm chapters (second half). On full-course batches, aim for ~40-45% "midterm" and ~55-60% "final".
   - Language loyalty: Match the source language (Arabic for Arabic courses; English for IT/Science/Math, with brief Arabic in parentheses only for tough terms).
   - Options: Exactly 4 unique choices. No letter prefixes (A, B, C, D) and no "All/None of the above" (reframe True/False, 3-option, or "All of the above" items into 4 concrete choices).
   - Balance & Formatting: Distribute `correctIndex` evenly across 0, 1, 2, 3; target ~35% easy, 40% medium, 25% hard; use plain text + Unicode math only (never LaTeX `$...$`).
   - Provide the full JSON file for download (and a curated 30–40 high-value JSON if the full bank is larger).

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

---

## 6. Standardized AI Question Bank Document Prompt (JSON + HTML-to-PDF)

> Use this companion to the quiz-generation prompt when you want both the platform-ready JSON and a polished, printable question bank from the same attached material. The JSON is the source of truth; the HTML document must mirror it exactly, item for item.

```text
You are an expert university professor, assessment designer, and editorial document designer. Use the attached lecture slides, lab sheets, textbook excerpts, past-exam screenshots, or PDFs to create a reliable question bank and a visually stunning study document.

Create TWO synchronized deliverables:
1. A platform-ready JSON question bank using the exact schema below.
2. A single-file, self-contained HTML question bank that is visually polished, mobile-friendly, and optimized for A4 PDF export.

The finalized JSON is the single source of truth. Build the HTML from that exact question list. Every question, option, answer, explanation, chapter, topic, difficulty, examScope, and tag represented in the JSON must appear in the HTML without changing its meaning, omitting items, adding new questions, or reordering questions. Render metadata such as tags and difficulty as compact labels so all JSON information is represented without cluttering the page.

### 1. SOURCE HANDLING AND QUESTION QUALITY
- If the attachment contains past-exam questions, extract every readable, relevant question, deduplicate repeated items, and discard unreadable/garbled captures. Treat a student's selected answer as unverified; independently verify the correct answer from the material or reliable subject reasoning.
- If the attachment contains lecture, lab, or textbook material, generate high-yield exam-style questions that cover all attached chapters/modules evenly. Include appropriate definitions, applications, edge cases, code/packet traces, or calculations based on the subject.
- Use only information supported by the attachments or necessary to verify the answer. Do not invent course-specific facts. If the source does not establish a required detail, avoid making it the basis of a question.
- Create clear stems, plausible but unambiguously incorrect distractors, and concise explanations for why the correct option is right. Explanations may briefly clarify why a tempting distractor is wrong.
- Remove duplicates and avoid overloading any one chapter. If the material covers a full course, balance coverage across chapters and use the Midterm/Final scope rules below.

### 2. LANGUAGE, SCOPE, AND JSON SCHEMA
- Match the source material's language. Use clear academic Arabic for Arabic material, and English for English IT/Science/Math material. In English content, add Arabic in parentheses only for difficult terms where it helps.
- Tag every question with `examScope`: `midterm` for midterm / first-half content and `final` for post-midterm / second-half content. If the attachment covers the full course, aim for approximately 40–45% midterm and 55–60% final questions. If it covers only one scope, use that scope for all questions. Do not guess scope when the source provides no basis; use the course's chapter ordering and clearly note any assumption in the overview.
- Every question must use exactly four unique, concrete options. Do not use letter prefixes or "All/None of the above" (including Arabic equivalents). Reframe True/False or short-option source items to test the same concept with four concrete choices.
- Distribute `correctIndex` (0-based, 0–3) as evenly as possible. Target about 35% easy, 40% medium, and 25% hard across the full bank; use reasonable rounding for small banks.
- Use plain text and Unicode math symbols (∀, ¬, ∧, ∨, →, ≤, ≥, ≠, x², √). Never use LaTeX delimiters such as `$...$`.
- Output JSON with this exact structure and no extra per-question fields:

{
  "version": 1,
  "sourceTitle": "[Course / Resource Title]",
  "questions": [
    {
      "chapter": "[Module / Chapter Name]",
      "topic": "[Specific Concept]",
      "difficulty": "easy",
      "examScope": "midterm",
      "tags": ["tag1", "tag2"],
      "question": "Clear question stem...",
      "options": ["Option 0", "Option 1", "Option 2", "Option 3"],
      "correctIndex": 0,
      "explanation": "Concise explanation of why the correct option is right."
    }
  ]
}

Valid values: `difficulty` is `easy`, `medium`, or `hard`; `examScope` is `midterm` or `final`; `correctIndex` is an integer from 0 to 3. Ensure the JSON parses and every question satisfies the schema before producing the HTML.

### 3. HTML DOCUMENT CONTENT AND SYNCHRONIZATION
- Include a professional cover/header with course/resource title, question count, and covered chapters/modules. Do not add a long preface.
- Put a compact overview table on page 1 showing question counts by chapter/module (and scope when useful).
- Present every question as a clearly numbered, self-contained card in the same order as the JSON. Show its chapter, topic, difficulty, exam scope, and tags as compact metadata.
- Display all four options exactly as written in the JSON. Clearly highlight the correct option with a check mark and accessible text such as "Correct answer"; do not rely on color alone. Place the explanation directly below the options.
- Preserve the exact question, option, answer, and explanation text from the JSON. Do not silently correct, paraphrase, translate, shorten, or supplement content in the HTML. If you identify an error while checking, correct it in the JSON first, then render the corrected JSON consistently in the HTML.
- Use semantic HTML, accessible contrast, and appropriate bidirectional text handling (`dir="rtl"` for Arabic content, `dir="ltr"` for English content, and `dir="auto"` for mixed-language text/code) so Arabic and English render correctly together.

### 4. VISUAL THEME: MATCH THE SUMMARY GUIDE
Use the same modern, elegant visual language as the Exam Survival Guide summary prompt:
- Embed all CSS in the HTML. Use Cairo or Tajawal typography, dark-slate text, a clean off-white background, restrained emerald/blue accents, and rounded cards with subtle tints and soft borders/shadows.
- Use amber/red accents for caution or exam-trap callouts, emerald/blue accents for correct answers and explanations, and a slate/dark monospace treatment for code or technical notation. Keep the question bank calm and highly legible; decorative visuals must never compete with the questions.
- Style the overview table with a clear header, minimal borders, and alternating row shading. Use generous whitespace, consistent hierarchy, and clear separation between questions.
- Make the layout responsive and mobile-first with no horizontal scrolling. Keep tables and code readable on narrow screens.

### 5. A4 PRINT AND OUTPUT REQUIREMENTS
- Include `@media print` and `@page { size: A4; margin: 15mm; }` rules. Ensure every question card stays intact across pages (`break-inside: avoid` / `page-break-inside: avoid` where practical), while allowing very long cards to flow rather than clip. Repeat table headers on printed pages where supported.
- Keep backgrounds and answer markings legible in grayscale and when browser background graphics are disabled. Do not use scripts, external images, or dependencies; the HTML must work as one self-contained file. A Google Font may be imported with a sensible system-font fallback.
- Provide the JSON as `[course_name]_exam_bank.json` and the HTML as `[course_name]_question_bank.html`. If file attachments/downloads are supported, provide both files. Otherwise, return two clearly labeled code blocks with the complete JSON and complete HTML, and no commentary between them.
- Before finishing, verify: the JSON parses; each question has exactly four unique options and a valid correctIndex; every JSON question appears exactly once in the HTML; the answer key and explanations match; chapter counts in the overview are accurate; and RTL/LTR and print rules are present.
```
