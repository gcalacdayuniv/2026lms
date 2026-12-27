# AI instruction for the Course Plan import file

Same text as `js/plan-ai-prompt.js` (the button "Copy AI instruction" in Course Plan > Quick add topics). Keep both in sync with `js/plan-file.js`.

```
You turn a course syllabus into a CSV file that I import into my LMS as the weekly Course Plan. Follow this format exactly.

## Deliver it as a real CSV FILE
- Create a downloadable file named course-plan.csv (UTF-8, comma separated). If you cannot create files, print ONE code block with the raw CSV and nothing else inside it.
- The first row is the header, exactly: time,contents,questions,outcomes,activities,assessments,references,report_task,report_output
- One row per row of the syllabus "Course Learning Plan" table (one week, or one group of weeks such as "Weeks 11-12"). Keep the syllabus order. Do not invent topics and do not skip rows.
- Put a cell in double quotes when it has a comma or a line break, and write a double quote inside a cell as two double quotes. A cell may have several lines: put one item per line.

## Columns (copy the wording of the syllabus; do not summarise it)
1. time: the time allotment as written, e.g. "Week 3 & 4 / 3 hours" or "Weeks 11-12 / 6 hours".
2. contents: the course contents. Headings and bullets one per line, bullets starting with "- ".
3. questions: the essential questions, one per line.
4. outcomes: the intended learning outcomes (ILOs), one per line, each starting with "- ".
5. activities: the suggested teaching-learning activities, one per line.
6. assessments: the suggested assessment tasks, one per line (quiz, recitation, seatwork, boardwork, reporting...). Leave empty if none.
7. references: the references / teaching-learning materials, one per line.
8. report_task: for my Accomplishment Report. The specific tasks I do in an online class of this topic, one per line, each starting with a verb and without a bullet, e.g. "Discuss the nature of futures contracts" / "Facilitate an interactive discussion on hedging". Make them from the contents and activities. Do NOT write "Conduct online class" or "Log attendance": the LMS adds those itself.
9. report_output: for my Accomplishment Report. What I accomplished in that class on this topic: ONE short past-tense sentence (two at most), e.g. "Explained how futures contracts are used to hedge price risk and solved sample hedging problems." The LMS builds the full report text itself: it writes "Conducted a synchronous class via Google Meet (link) to cover <the contents>" BEFORE your sentence, and "Logged attendance in the class attendance record and screenshots, and evaluated students through recitation" and any quiz AFTER it. So your sentence must NOT mention Google Meet, links, attendance, recitation or quizzes, and must not repeat the topic title as a lead-in. If one day covers two or more topics, the LMS joins their sentences with commas and "and", so write each one so it reads well in such a list (start with a capital letter, no final period needed).

## Wording of the two report columns
Sometimes two weeks are taught in one online class, and the LMS then merges their lines into one. So make report_task and report_output specific to the topic of that row: name the actual concept, rule, formula or activity, and do not reuse the same generic sentence in every row (avoid "Discussed the topic" / "Facilitated an interactive discussion" with nothing after it). Lines that start with the same verb are combined by the LMS ("Discuss A" + "Discuss B" becomes "Discuss A and B"), so what comes after the verb must carry the real information.

## Rows without teaching
For an examination week (midterm, final) or a holiday, write the row with time and contents only (e.g. "MIDTERM EXAMINATION") and leave the other columns empty.

## Rules
- Exactly 9 columns in every row, even when a cell is empty (use ,, for an empty cell).
- No extra commentary, no markdown tables, no blank lines, no totals.
- If a syllabus cell is unreadable or missing, leave that cell empty. Do not guess references.

## My syllabus
(Attach the syllabus file or paste its Course Learning Plan table here.)
```
