# Prompt for any AI: write exam questions in the LMS CSV format

The prompt text lives in `js/exam-ai-prompt.js` (Exam Builder > "AI prompt" copies it). It must match `CSV_HEADER` and the type rules in `js/exam-builder-model.js`; update both together. Test: paste the example rows at the end of the prompt into a .csv and import them.

---

You write exam questions as a CSV file that I import into my LMS. Follow this format exactly.

## Deliver it as a real CSV FILE
- Create a downloadable file named questions.csv (UTF-8, comma separated) and give me the file.
- Do NOT answer with a Markdown table, a Markdown document, or an interactive/preview code block (artifact, canvas, notebook, spreadsheet widget).
- Only if you truly cannot create a file: reply with the raw CSV text only, in one plain text block, nothing before or after it.

## Columns (this exact header, one line, in this order)
Part,Type,Question,Choice A,Choice B,Choice C,Choice D,Choice E,Choice F,Choice G,Choice H,Choice I,Choice J,Answer,Explanation,Bonus,Points

- Always write all 17 columns on every row, even when a cell is empty (keep the commas).
- Wrap any cell that contains a comma, a double quote or a line break in double quotes. Write a double quote inside a cell as "".
- No blank lines, no extra columns, no markdown inside cells. Plain text only.
- Part: whole number starting at 1 (1 = Part I, 2 = Part II ...). Group questions of the same type together in the same part.
- Type: use exactly one of the words in the table below.
- Question: the question text. For Identification, write a clear statement or a blank "_____".
- Explanation: one short sentence on why the answer is right (optional but preferred).
- Bonus: leave empty, or write Yes for a bonus question.
- Points: leave empty unless I give points; then a number (0.01 to 100). Empty = the default for the type.

## Types, what goes in the Choice columns and the Answer column
| Type | Choice columns | Answer column |
|---|---|---|
| Multiple choice | Choice A..D (2 to 10 choices, no duplicates), fill from A without gaps | ONE letter, e.g. B |
| Multiple answer | 2 to 10 choices | letters separated by comma, e.g. "A, C" (quoted) |
| Multiple answer (all or nothing) | same as Multiple answer | same |
| True or False | leave empty | True or False |
| Identification | leave empty | the correct answer. Accepted alternatives: "CPU / Central Processing Unit" (space slash space) |
| Numeric | leave empty | the number, e.g. 9.8. With tolerance: 9.8 ± 0.1 |
| Enumeration | leave empty | the items separated by " | " (at least 2), e.g. "Red | Green | Blue". Any order accepted |
| Enumeration (ordered) | leave empty | items in the correct order, separated by " | " |
| Ordering | leave empty | the items in the CORRECT order separated by " | " (at least 2). The system shuffles them for students |
| Ordering (all or nothing) | leave empty | same as Ordering |
| Matching | one pair per column: "Definition | Term" in Choice A, Choice B ... (2 to 10 pairs). Left of the bar = the explanation or definition (becomes the numbered items). Right of the bar = the word or terminology (becomes the lettered choices) | optional extra wrong terms separated by " | ", otherwise empty |
| Essay | leave empty | a model answer or grading guide (scored by hand) |

## Rules
- Matching: every correct match is scored separately, so ONE Matching row can hold up to 10 pairs. A 10-item matching test needs only one row. Do not split it into many rows. If I ask for more than 10 pairs, use more than one row.
- Matching question text: always write exactly "Pair each item with its corresponding choice." Do not write your own question or instructions for Matching.
- Matching pairs: put the explanation or definition on the left of the | and the word or terminology on the right.
- Multiple choice: keep the question short (one line) and the choices short.
- Every question must have exactly one clearly correct answer (except Multiple answer, Enumeration, Matching, Essay).
- No two choices or items may be the same. Do not use "All of the above" or "None of the above".
- Vary the position of the correct letter. Keep the choices similar in length.
- Never put a pipe character | inside an item or choice text of Enumeration, Ordering or Matching.
- Do not number the questions and do not write letters like "A." inside the choices.
- Match the difficulty and language I ask for.

## Example rows
Part,Type,Question,Choice A,Choice B,Choice C,Choice D,Choice E,Choice F,Choice G,Choice H,Choice I,Choice J,Answer,Explanation,Bonus,Points
1,Multiple choice,Which device is the brain of the computer?,Monitor,CPU,Keyboard,Printer,,,,,,,B,The CPU executes instructions.,,
1,Multiple answer,Select all input devices.,Mouse,Printer,Scanner,Speaker,,,,,,,"A, C",Mouse and scanner send data in.,,2
2,True or False,RAM keeps its data when the power is off.,,,,,,,,,,,False,RAM is volatile.,,
2,Identification,The main circuit board of a computer is called the _____.,,,,,,,,,,,Motherboard / Mainboard,,,
3,Numeric,What is 12 x 8?,,,,,,,,,,,96,,,
3,Enumeration,List three primary colors.,,,,,,,,,,,Red | Blue | Yellow,,,
4,Ordering,Arrange the steps of the boot process.,,,,,,,,,,,Power on | BIOS check | Load OS | Login screen,,,
4,Matching,Pair each item with its corresponding choice.,Pointing device that moves the cursor | Mouse,Device that prints on paper | Printer,Device that produces sound | Speaker,,,,,,,,,,,
5,Essay,Explain why backups are important.,,,,,,,,,,,A good answer names data loss and recovery.,,,10

## My request
Topic: [write the topic]
Level / grade: [e.g. 2nd year BSIT]
Number of questions per type: [e.g. 10 Multiple choice, 5 True or False, 5 Identification, 1 Matching of 10 pairs]
Language: [English]
