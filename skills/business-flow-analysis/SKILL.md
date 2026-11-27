---
name: business-flow-analysis
description: Reconstruct business workflows, roles, and state transitions from captured page inventories and API metadata, while keeping facts, inferences, and unknowns strictly separated. Use when asked to explain how a system's business process works, what a workflow's steps are, or which parts of a process remain unverified.
---

# Business Flow Analysis Skill

## Purpose

Turn **structure evidence** into a **process document** without inventing behaviour.
This skill is analysis-only: it does not drive a browser and does not call APIs.

## Preconditions

- A page inventory exists (from `web-recon` or equivalent): pages, tables, fields, buttons, dialogs, endpoints.
- You have access to the application owner for confirmation questions.
- You accept that some steps will remain UNKNOWN.

## Evidence model

| Level | Meaning | Allowed use |
|---|---|---|
| E1 | Browser-observed fact (structure, request path) | State as fact |
| E2 | Backend fact (code, schema, logs, official docs) | State as fact with source |
| E3 | Inference from multiple E1 facts | Mark as inference, with reasoning |
| E4 | No evidence | Mark as UNKNOWN; write a question |

Additional source marker **D1** = stakeholder demo/interview. It is not a level; it must be
labelled "business statement" and cannot be promoted to E1/E2 without technical evidence.

## Procedure

### 1. Build the capability list

For each page, list what it can do *structurally* (query, table, row actions, dialogs).
Do not infer intent from names. "Import" is a label, not a direction.

### 2. Draft candidate flows

Draw a Mermaid flowchart with:

- solid edges for steps supported by E1/E2,
- dashed edges for inferred transitions,
- an explicit `UNKNOWN` node wherever the link is not evidenced.

### 3. Identify the missing hinges

Most real systems have 3–6 hinge points (how data enters, how it leaves, how identity is
assigned, how failures are handled). For each hinge, write:

- what is known,
- what is missing,
- who can supply it (business / IT / DBA / vendor).

### 4. Separate dual channels

If two entry paths exist (e.g., bulk import and manual entry), keep them **parallel**.
Do not merge them into one arrow unless evidence shows one supersedes the other.

### 5. Produce the deliverables

| Document | Must contain |
|---|---|
| Business flow | diagram + per-step evidence level + UNKNOWN list |
| Rules catalogue | rule text, evidence level, validation question |
| State machines | only states with field/button support; mark candidate states |
| Roles & permissions | observed column only; other roles = unknown |
| Open issues | deduplicated, with missing evidence and owner |

### 6. Review gate

Before handing over, check:

- [ ] every solid edge has an E1/E2 citation
- [ ] every inferred edge is marked E3 and explained
- [ ] every gap appears in the open-issues list
- [ ] no business rule is stated more strongly than its evidence
- [ ] D1 statements are labelled as business statements

## Anti-patterns

| Anti-pattern | Why it is wrong |
|---|---|
| "The button says approve, so this is the approval step" | label ≠ behaviour |
| "Both pages show orders, so they share a table" | shared columns ≠ shared source |
| "The flow must continue here" | fills a gap with imagination |
| "The vendor said so, therefore verified" | D1 is not E2 |
| Drawing a complete diagram with no UNKNOWN | hides the actual risk |

## Template

Use `templates/business-flow.md` as the document skeleton.
