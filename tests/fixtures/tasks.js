// Made-up to-do list for the calendar tests. Not the team's real tasks (those live in
// Supabase and on each laptop), so nothing here is private.
const T = (due, title, owner, area, notes = '', status = 'To do') => ({ due, title, owner, area, notes, status });
export const SAMPLE_TASKS = [
  T('2026-11-17', 'Sale ads: 3 videos and 2 static', '', 'Sale', '', 'Done'),
  T('2026-11-17', 'Sale emails', '', 'Sale', '', 'Done'),
  T('2026-11-17', 'Sale banner on the website', '', 'Sale', '', 'Done'),
  T('2026-11-17', 'Sale plan', '', 'Sale', 'Sample note, long on purpose: tier one, tier two, tier three; free shipping above a threshold, so this line folds in the calendar file.', 'Done'),
  T('2026-12-01', 'Write the welcome email', 'Ben', 'Customers'),
  T('2026-12-02', 'Product photo shoot', 'Ana', 'Content'),
  T('2026-12-03', 'Order more boxes', 'Ana', 'Product'),
  T('2026-12-07', 'FAQs', 'Cleo', 'Website'),
  T('2026-12-09', 'Plan next month', 'Ben', 'Other'),
  T(null, 'Tidy the product tags', 'Ben', 'Product'),
];

// A made-up team for tests (the real team lives in Supabase only)
export const SAMPLE_TEAM = [
  { email: 'ana@local', name: 'Ana', research_cap: 2 },
  { email: 'ben@local', name: 'Ben', research_cap: 3 },
  { email: 'cleo@local', name: 'Cleo', research_cap: 3 },
];
