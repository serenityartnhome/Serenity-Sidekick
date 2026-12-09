// Starting records. Key dates, strategy sections and monthly targets are added when their
// table is empty. Example data is only added from the "Load examples" button on Research
// home, flagged example: true so "Remove examples" can delete exactly those rows.
import { addDays } from '../core/util.js';

// Lunar dates are for the year shown; confirm each one when you plan the campaign.
export const SEED_DATES = [
  { on_date: '2026-11-08', name: 'Diwali', type: 'Asian festival', notes: 'Festival of lights. Gold, light and new-beginnings angle.' },
  { on_date: '2026-11-11', name: "Singles' Day (11.11)", type: 'Sale', notes: 'Big for Asian-Australian shoppers.' },
  { on_date: '2026-11-27', name: 'Black Friday', type: 'Sale', notes: 'Biggest sale weekend of the year.' },
  { on_date: '2026-11-30', name: 'Cyber Monday', type: 'Sale', notes: 'Last day of the Black Friday run.' },
  { on_date: '2026-12-22', name: 'Dongzhi (Winter Solstice)', type: 'Asian festival', notes: 'Family reunion festival. Check date.' },
  { on_date: '2026-12-25', name: 'Christmas', type: 'Western holiday', notes: 'Check Australia Post last-shipping dates.' },
  { on_date: '2026-12-26', name: 'Boxing Day sales', type: 'Sale', notes: '' },
  { on_date: '2027-02-06', name: 'Lunar New Year (Year of the Goat)', type: 'Asian festival', notes: 'Main feng shui moment: zodiac, luck and wealth pieces.' },
  { on_date: '2027-02-14', name: "Valentine's Day", type: 'Western holiday', notes: 'Rose quartz, love and couples bracelets.' },
  { on_date: '2027-02-20', name: 'Lantern Festival', type: 'Asian festival', notes: 'Last day of the Lunar New Year season.' },
  { on_date: '2027-05-09', name: "Mother's Day (AU)", type: 'Western holiday', notes: '' },
  { on_date: '2027-06-30', name: 'End of financial year', type: 'Sale', notes: 'EOFY sale.' },
  { on_date: '2027-09-05', name: "Father's Day (AU)", type: 'Western holiday', notes: '' },
  { on_date: '2027-09-15', name: 'Mid-Autumn Festival', type: 'Asian festival', notes: 'Moon, reunion and gifting angle. Check date.' },
];

// Ideas added to the Idea wall once each (v = the version that added it). The team's real
// ideas live in Supabase (and site/data/team-plan.json on each laptop), not in the code.
export const SEED_WALL = [];

// Local mode only, so a fresh copy can open without Supabase. The real team lives in the
// Supabase team table, never in the code.
export const SEED_TEAM = [
  { email: 'you@local', name: 'You', research_cap: 3 },
];
// Old placeholder names to rename once in a browser (none any more)
export const TEAM_RENAMES = {};

// Two tasks from the first seed were reworded; an untouched copy is removed on load
export const RETIRED_SEED_TASKS = ['Website and email conversion', 'Dashboard tidy and live stats'];

// The team's to-do list lives in Supabase (and site/data/team-plan.json on each laptop),
// not in the code, so the repo holds no business plans. These stay empty on purpose.
export const SEED_TASKS = [];
export const SEED_TASKS_V2 = [];
export const SEED_TASKS_V3 = [];
export const SEED_TASKS_V4 = [];

// The Mercif strategy sections, with what to write in each for Serenity
export const STRATEGY_PROMPTS = Object.fromEntries([
  ['Intro', 'What Serenity Art & Home is, who it serves and what this strategy covers.'],
  ['Mission', 'Why Serenity exists, in one or two sentences.'],
  ['Vision', 'Where the brand is going in 3 to 5 years.'],
  ['Values', 'Three to five values with one line each on how they show up in content.'],
  ['Brand story', 'The founder story, the feng shui heritage and why each piece is made the way it is.'],
  ['Market + SWOT', 'Strengths, weaknesses, opportunities, threats. Who else sells feng shui and crystal jewellery in Australia.'],
  ['Positioning', 'Where Serenity sits against competitors (e.g. meaning and craft vs price and trend).'],
  ['Current state', 'Followers, reach, best-performing content and sales from social today. Link the Dashboard tab numbers.'],
  ['Personas', 'Two or three customers: who they are, what they believe, what they buy and why.'],
  ['Content pillars', 'Educational, Entertainment, Inspirational, Promotional: what each means for Serenity, with examples.'],
  ['KPIs', 'What we measure each month: pieces posted, 3-second hold, saves, shares, ad CPP, revenue from social.'],
  ['Quarterly review', 'Next review date, agenda and action items from the last review.'],
]);
export const SEED_STRATEGY = Object.keys(STRATEGY_PROMPTS).map((title, position) => ({ title, body: '', owner: '', status: 'Not started', position }));

// Monthly plan defaults, per format
export const DEFAULT_TARGETS = { Reel: 12, Carousel: 6, 'Static post': 4, Story: 12, 'Ad creative': 6, 'Blog post': 2, Email: 4 };

// Example records so every screen has something to show. newId gives database ids.
export function exampleData(day, newId) {
  const ago = (n) => `${addDays(day, -n)}T09:00:00Z`;
  const month = day.slice(0, 7);
  const nextMonth = addDays(`${month}-28`, 7).slice(0, 7);
  const [o1, o2, o3, o4, t1, t2, t3, q1, q2, q3, s1, c1, c2, p1, p2, p3, p4] = Array.from({ length: 17 }, newId);
  const ex = { example: true, archived: false, link: '', notes: '' };
  const research = [
    { id: o1, kind: 'outlier', title: 'My grandmother never took off her jade', owner: 'Alex', pillar: 'Inspirational', created_at: ago(1), data: { platform: 'TikTok', account: '@jadestories', followers: 8200, views: 412000, format: 'storytelling', tag: 'cross-industry', hook: 'Text: "My grandmother never took off her jade. Here is why."', visual: 'Old photo of a wrist with a jade bangle, cut to the same bangle today.', concept: 'Heirloom story that gives the stone meaning.', emotion: 'Nostalgia and belonging', sentiment: 'Comments share their own family jade stories.', apply: 'Ask customers for heirloom stories, then show the Serenity piece that continues it.', stars: 5, hours: 0.5 } },
    { id: o2, kind: 'outlier', title: 'Bead stacking ASMR', owner: 'Sam', pillar: 'Entertainment', created_at: ago(3), data: { platform: 'Instagram', account: '@stonesandstrings', followers: 21000, views: 268000, format: 'ASMR', tag: 'Serenity-specific', hook: 'Sound: beads clicking onto elastic, no music.', visual: 'Macro shot of hands stringing beads on linen.', concept: 'Satisfying making-of with no talking.', emotion: 'Calm', sentiment: 'People ask where to buy the beads.', apply: 'Film one bracelet being strung, end on the finished Pixiu.', stars: 4, hours: 1 } },
    { id: o3, kind: 'outlier', title: 'What your bracelet hand means', owner: 'Alex', pillar: 'Educational', created_at: ago(5), data: { platform: 'TikTok', account: '@fengshuiwithmei', followers: 34000, views: 190000, format: 'voiceover', tag: 'competitor', hook: 'Text: "You are wearing your Pixiu on the wrong hand."', visual: 'Two wrists side by side with a red cross and a tick.', concept: 'Myth-busting a common mistake.', emotion: 'Curiosity, fear of getting it wrong', sentiment: 'Lots of "wait, which hand?" questions.', apply: 'Our own left-hand / right-hand explainer, then link the Pixiu guide.', stars: 4, hours: 0.5 } },
    { id: o4, kind: 'outlier', title: 'Unboxing a gift for mum', owner: 'You', pillar: 'Promotional', created_at: ago(40), data: { platform: 'Instagram', account: '@giftsbyella', followers: 61000, views: 120000, format: 'unboxing', tag: 'cross-industry', hook: 'Mum crying before the box is open.', visual: 'Gift box, tissue, slow reveal.', concept: 'Reaction video as social proof.', emotion: 'Love', sentiment: 'Tagging siblings for Mother\'s Day.', apply: 'Collect customer gift reactions before Mother\'s Day.', stars: 3, hours: 0 } },
    { id: t1, kind: 'trend', title: 'Things I do for luck', owner: 'Sam', created_at: ago(2), data: { trend_type: 'format', trend_source: 'TikTok Creative Center AU', first_seen: addDays(day, -6), use_by: addDays(day, 1), state: 'Use now' } },
    { id: t2, kind: 'trend', title: 'Year of the Goat predictions', owner: 'Alex', created_at: ago(4), data: { trend_type: 'news', trend_source: 'Later monthly roundup', first_seen: addDays(day, -8), use_by: addDays(day, 60), state: 'Watch' } },
    { id: t3, kind: 'trend', title: 'Slow "get ready with me" with jewellery', owner: 'Sam', created_at: ago(20), data: { trend_type: 'sound', trend_source: '@whatstrending', first_seen: addDays(day, -25), use_by: addDays(day, -3), state: 'Use now' } },
    { id: q1, kind: 'question', title: 'Can I shower with my Pixiu bracelet?', owner: 'Alex', created_at: ago(6), data: { q_source: 'DM', times: 14, sentiment: 'Curious', q_status: 'New' } },
    { id: q2, kind: 'question', title: 'Which hand do I wear it on?', owner: 'Sam', created_at: ago(9), data: { q_source: 'own post', times: 22, sentiment: 'Needs clarity', q_status: 'Idea created' } },
    { id: q3, kind: 'question', title: 'Is the jade real? How can I tell?', owner: 'Alex', created_at: ago(12), data: { q_source: 'product review', times: 6, sentiment: 'Concerned', q_status: 'New' } },
    { id: s1, kind: 'search', title: '"Pixiu bracelet meaning" searches peak before Lunar New Year', owner: 'You', created_at: ago(35), notes: 'Google Trends AU: 3× higher in January.', data: { hours: 0.5 } },
    { id: c1, kind: 'competitor', title: 'Feng shui shop: weekly "lucky colour" posts', owner: 'Alex', created_at: ago(8), data: { platform: 'Instagram', account: '@luckyshop_au', top_post: 'Your lucky colour this week', views: 96000 } },
    { id: c2, kind: 'competitor', title: 'Crystal brand: crystal-of-the-month series', owner: 'Sam', created_at: ago(10), data: { platform: 'TikTok', account: '@crystalhouse', top_post: 'Rose quartz, explained in 20 seconds', views: 152000 } },
    { id: p1, kind: 'post', title: 'Stop wearing your Pixiu like this', owner: 'Alex', created_at: ago(14), data: { platform: 'Instagram', format: 'Reel', posted_on: addDays(day, -14), views: 48200, result: 'Winner', ab_pair: p4, '48h': { hold: 71, watch: 9.8, saves: 120, shares: 64 }, '7d': { hold: 74, watch: 10.4, saves: 210, shares: 98 } } },
    { id: p2, kind: 'post', title: 'Meet the hands that string every bracelet', owner: 'Sam', created_at: ago(20), data: { platform: 'Instagram', format: 'Reel', posted_on: addDays(day, -20), views: 31500, result: 'Winner', '48h': { hold: 66, watch: 12.1, saves: 80, shares: 31 }, '7d': { hold: 68, watch: 12.6, saves: 140, shares: 52 } } },
    { id: p3, kind: 'post', title: '5 crystals for a calmer home', owner: 'You', created_at: ago(25), data: { platform: 'Instagram', format: 'Carousel', posted_on: addDays(day, -25), views: 9100, result: 'Tested', '48h': { hold: 55, watch: 6.2, saves: 95, shares: 12 }, '7d': { hold: 57, watch: 6.5, saves: 160, shares: 20 } } },
    { id: p4, kind: 'post', title: 'Today we are making a Pixiu bracelet', owner: 'Alex', created_at: ago(30), data: { platform: 'Instagram', format: 'Reel', posted_on: addDays(day, -30), views: 3800, result: 'Underperformed', ab_pair: p1, '48h': { hold: 39, watch: 4.1, saves: 9, shares: 2 }, '7d': { hold: 41, watch: 4.4, saves: 15, shares: 3 } } },
  ].map((r) => ({ ...ex, ...r }));

  const [launch] = [newId()];
  const launches = [{ id: launch, name: 'Jade Pixiu bracelet', product: 'Jade Pixiu bracelet', launch_on: addDays(day, 18), status: 'In progress', notes: 'Wealth and protection angle. Lead with the heirloom story.', example: true }];

  const [i1, i2, i3, i4, i5, i6, i7, i8] = Array.from({ length: 8 }, newId);
  const idea = (id, title, pillar, format, source_id, status, owner) => ({ id, title, pillar, format, month: nextMonth, source_id, status, owner, item_id: null, notes: '', example: true });
  const ideas = [
    idea(i1, 'The jade my grandmother left me', 'Inspirational', 'Reel', o1, 'Approved', 'Alex'),
    idea(i2, 'Stringing a Pixiu bracelet, start to finish', 'Entertainment', 'Reel', o2, 'Ready for check', 'Sam'),
    idea(i3, 'Left hand or right hand? The Pixiu rule', 'Educational', 'Reel', q2, 'In review', 'Alex'),
    idea(i4, 'Can you shower with your bracelet?', 'Educational', 'Carousel', q1, 'Draft', 'Sam'),
    idea(i5, 'My lucky rituals before Lunar New Year', 'Entertainment', 'Reel', t1, 'Draft', 'Sam'),
    idea(i6, 'How to tell real jade', 'Educational', 'Blog post', q3, 'Draft', 'You'),
    idea(i7, 'Year of the Goat: what to wear', 'Promotional', 'Email', t2, 'Ready for check', 'You'),
    idea(i8, 'Gift guide for mum', 'Promotional', 'Carousel', null, 'Draft', 'Alex'),
  ];

  const item = (o) => ({ channel: 'Social', format: 'Reel', platform: 'Instagram', status: 'Drafting', owner: 'Alex', due: null, publish_on: null, launch_id: null, idea_id: null, pillar: null, link: '', notes: '', review_note: '', checklist: [], comments: [], history: [], status_since: ago(1), example: true, ...o, id: newId() });
  const items = [
    item({ title: 'Teaser: something green is coming', launch_id: launch, due: addDays(day, -1), status: 'Drafting', status_since: ago(5), pillar: 'Promotional' }),
    item({ title: 'Launch ad: the heirloom hook', channel: 'Ad', format: 'Ad creative', platform: 'Meta Ads', launch_id: launch, due: addDays(day, 2), status: 'Review', status_since: ago(3), owner: 'Sam', pillar: 'Promotional' }),
    item({ title: 'Launch email: meet the Jade Pixiu', channel: 'Email', format: 'Email', platform: 'Klaviyo', launch_id: launch, due: addDays(day, 10), status: 'Idea', owner: 'You', pillar: 'Promotional' }),
    item({ title: 'Left hand or right hand? The Pixiu rule', due: addDays(day, 1), status: 'Drafting', idea_id: i3, pillar: 'Educational', review_note: 'Open on the wrong-hand shot. Cut the intro to 2 seconds.', status_since: ago(1) }),
    item({ title: 'Diwali: gold and new beginnings', format: 'Carousel', due: addDays(day, 4), status: 'Review', status_since: ago(1), owner: 'Sam', pillar: 'Inspirational' }),
    item({ title: 'Black Friday early access email', channel: 'Email', format: 'Email', platform: 'Klaviyo', due: addDays(day, 12), status: 'Idea', owner: 'You', pillar: 'Promotional' }),
    item({ title: 'Blog: the meaning of Pixiu', channel: 'Blog', format: 'Blog post', platform: 'Blog', due: addDays(day, 6), status: 'Approved', owner: 'Alex', pillar: 'Educational' }),
    item({ title: 'Stop wearing your Pixiu like this', status: 'Live', publish_on: addDays(day, -14), due: addDays(day, -15), pillar: 'Educational' }),
  ];
  return { research, launches, ideas, items };
}
