# FileSure demo-proj
 
https://filesure-demo-project.netlify.app/

A simple single-page static website that turns a company's filings JSON (`filings.json`) into a one-minute story — showing year-by-year revenue and profit, flagging hidden data problems, and keeping facts separate from assumptions.

## Core Rules

- Never silently change or invent a number.
- Missing financial years stay missing (no filler or interpolation).
- Conflicts, duplicates, revisions, and suspected unit errors are surfaced clearly in the Audit Log with their filing IDs.

## Project Structure

```text
filesure-proj/
├── index.html                  # Single-page layout (desktop & mobile)
├── styles.css                  # Styling, dark mode & responsive rules
├── filings.json                # Sample source dataset (unmodified)
├── js/
│   ├── data-engine.js          # Pure data logic: validation, normalization & audit
│   ├── charts.js               # Responsive revenue & profit charts
│   └── app.js                  # UI rendering, JSON upload & Audit Log drawer
├── tests/
│   └── data-engine.test.js     # Unit tests for the data engine
└── ai-chats/
    └── filesure-conversation.md # Conversation transcript
```

## How to Run Locally

Because the app loads ES modules and `filings.json`, open it through a local static server:

```bash
npx serve .
```

Or with Python:

```bash
python -m http.server 8000
```

Then open the local URL in your browser (for example, `http://localhost:8000`). You can also click **Load JSON** in the top bar to test with your own file or pasted JSON.

## Running Tests

Requires Node.js (uses the built-in test runner, no extra packages needed):

```bash
node --test
```

## Note

The included `filings.json` (*Tarangini Packaging Private Limited*) is synthetic sample data.
