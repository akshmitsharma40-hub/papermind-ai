# Papermind AI

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![React 19](https://img.shields.io/badge/React-19-61DAFB.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6.svg?logo=typescript&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF.svg)
![Node.js 20.19+](https://img.shields.io/badge/Node.js-20.19%2B-5FA04E.svg)

![Papermind AI demo dashboard](docs/papermind-demo.png)

Papermind AI is a browser-based question paper predictor. It reads previous year question papers, finds the questions that repeat or rotate, and builds a predicted question paper from the real questions it found.

The app runs fully in the browser. No backend, no account, and no API key are needed. Your files stay on your computer.

**Live demo:** [https://akshmitsharma40-hub.github.io/papermind-ai/](https://akshmitsharma40-hub.github.io/papermind-ai/) — click **Try the sample** to try it without uploading anything.

## Features

- **Read many file types:** upload PDF, DOCX, TXT, MD, CSV, TSV, XLSX, XLS, PNG, JPG, JPEG, or WEBP files. A ZIP file is unpacked into separate papers.
- **Text and OCR:** PDFs are read from their text layer. Scanned pages and images are read with on-device OCR using Tesseract.js.
- **Question and mark reading:** the parser finds questions, sub-parts, sections, internal choice (OR), and marks. It handles marks printed in brackets, like `[5]`, in short form like `5M`, or as totals like `10 × 1 = 10`.
- **Pattern detection:** the same question asked in different papers is grouped into one pattern. Questions are matched with word stemming, spelling variants, common abbreviations, and corpus word weights. Two separate questions from one paper never merge.
- **Probability-ranked predictions:** every pattern gets a probability score, a confidence band, a priority rank, and the reasons behind the score.
- **Paper analysis:** section pattern, unit-wise prediction, most repeated questions, comeback questions, and concept rotations.
- **Predicted question paper:** Set A is built from the top ranked real questions, following the section structure and mark split of the uploaded papers. Set B is a second practice paper from the next ranked questions.
- **Exports:** download the predicted paper as PDF or text, and predictions as CSV.
- **Accuracy report:** backtesting holds out one year at a time and checks how well the predictions cover the real paper.
- **Study tools:** study priority ranking, revision sheet, and a study plan based on your exam date.
- **Saved in the browser:** the last analysis stays in local storage. You can also download a backup file and restore it later.
- **Demo mode:** try the app without uploading anything. It includes sample papers.

## Tech stack

- React 19 and TypeScript
- Vite
- pdfjs-dist (PDF text reading)
- mammoth (DOCX reading)
- xlsx (spreadsheet reading)
- tesseract.js (on-device OCR)
- Recharts (charts)
- lucide-react (icons)

There is no server, database, or AI service. All parsing, scoring, and paper building is plain TypeScript in `src/lib/`.

## Run locally

You need Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173` in your browser.

## Tests and build

```bash
npm test       # run the Node test checks
npm run build  # type check, tests, and production build
```

## How it works

1. **Extract** (`src/lib/extract.ts`, `src/lib/pdftext.ts`): read the file, rebuild lines from the PDF text layer, or run OCR for scans.
2. **Parse** (`src/lib/parse.ts`, `src/lib/text.ts`): clean the text, find questions and marks, and collect keywords from each full question.
3. **Analyze** (`src/lib/analyze.ts`): group repeated questions across papers, score each pattern with recency and frequency, cluster units, and check the predictions with a backtest.
4. **Build paper** (`src/lib/analyze.ts`, `src/lib/pdf.ts`, `src/lib/export.ts`): fill each section with real questions that match its marks and build the predicted paper.

## Notes

- The predicted paper is a study guide, not an official paper. Probabilities are estimates from the papers you upload.
- A single uploaded paper can fill one predicted paper. Upload more papers from different years to get stronger predictions and a second practice paper (Set B).
- Scanned PDFs use OCR. Always check the extracted questions and marks against the original paper.

## Disclaimer

This is a personal project. It is not connected to any exam board or university.
