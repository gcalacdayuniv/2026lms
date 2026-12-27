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
9. report_output: for my Accomplishment Report. ONE or two past-tense sentences of the output or deliverable of that class. Write the text {link} exactly once where the Google Meet link belongs, e.g. "Conducted a synchronous class via Google Meet {link} on the Derivatives Market; students explained how futures hedge price risk." Do NOT mention quizzes, recitation or attendance: the LMS adds those from my records.

## Rows without teaching
For an examination week (midterm, final) or a holiday, write the row with time and contents only (e.g. "MIDTERM EXAMINATION") and leave the other columns empty.

## Rules
- Exactly 9 columns in every row, even when a cell is empty (use ,, for an empty cell).
- No extra commentary, no markdown tables, no blank lines, no totals.
- If a syllabus cell is unreadable or missing, leave that cell empty. Do not guess references.

## My syllabus
(Attach the syllabus file or paste its Course Learning Plan table here.)
```
