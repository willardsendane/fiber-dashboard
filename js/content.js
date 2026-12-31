// Training tips. Samples for now: replace them with the picks from the playbook sheet.
export const TIPS = [
  { id: 'card', title: 'I’m stuck at card on file', tips: ['Bring it up early so it isn’t a surprise.', 'Remind them nothing is charged until service starts.', 'Hand them the phone, look away and stay quiet while they type.', '“You enter it yourself. I never see it or write it down.”'] },
  { id: 'hear', title: 'I keep hearing…', replies: [
    ['Not interested', '“I’ll show you this and I’ll be out of your hair.”'],
    ['Ask my spouse', 'Agree they should decide together. Reserve the spot while they talk it over.'],
    ['Is this a scam?', '“Fair question. Here’s what I can show you.” Then give proof they can look up.'],
    ['It’s a hassle', 'Techs do most of the work outside, and the Wi-Fi is running before they leave.'],
  ] },
  { id: 'home', title: 'I keep knocking and no one’s home', tips: ['Mark the street and hit it again at a different time of day.', 'Split the day into four quarters and start fresh each one.', 'Grade the day on pitches and speed tests, not sales.'] },
  { id: 'open', title: 'I am clunky on my opener', tips: ['Start friendly, and let them answer you.', 'Say you’ll be quick and it’s worth their time.', '“I know, you weren’t expecting anybody.”', 'Point out one specific thing you notice about their home.'] },
];

// Lines under "knocks since your last deal". A new one shows every 5 knocks, starting from the top.
export const PUSH = [
  'Every no brings you closer to a yes.',
  'Shake it off. New door, new shot.',
  'You control the knocks. The deals follow.',
  'Most people quit here. You don’t.',
  'Stay loose, smile and hit the next one.',
];
export const FRESH = 'Clean slate. Go get the next one.'; // at zero knocks

// The line a rep signs under. It also comes back after a long run with no deal.
export const PLEDGE = 'My word means something.';
// Shown at the end of every day, whatever the result.
export const EVERY_DAY = 'Control the controllables.';
// What a rep sees when they end a day. Change the words here.
export const DAY_END = {
  hit: { lines: ['I am', 'a man of', 'my word.'], text: 'You said it, and you did it.' }, // deal goal reached
  work: { title: 'You put in the work.', text: 'The deals follow the work. Keep this up and your goals will be accomplished in no time.' }, // knock goal reached
};

// When neither goal was reached: one true thing that went well, then one thing to do next. d holds the day's numbers.
export function shortDay(d) {
  const many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's'), next = d.last ? 'Next trip' : 'Tomorrow';
  const good = d.deals ? `You closed ${many(d.deals, 'deal')}. That’s ${d.earned} toward your trip goal.`
    : d.tests ? `You got ${many(d.tests, 'speed test')} done. Those are real conversations.`
    : d.knocks && d.onTime ? `You started on time and knocked ${many(d.knocks, 'door')}. That’s a habit to keep.`
    : d.knocks ? `You knocked ${many(d.knocks, 'door')}, and every one is practice for the next.`
    : 'Every rep has days like this, and one good day turns it around.';
  const fix = !d.knocks ? `${next}, just focus on that first knock by ${d.first}.`
    : d.lateStart ? `${next}, get to your first door by ${d.first} and you only need ${d.pace} knocks an hour.`
    : d.shortTime ? `${next}, keep knocking until ${d.stop}. The extra time gets you more conversations.`
    : d.did !== null && d.did < d.pace ? `${next}, pick it up from ${d.did} to ${d.pace} knocks an hour and you’ll hit your knock goal.`
    : `You were ${many(d.left, 'knock')} from your goal. ${next}, one more street gets you there.`;
  return { title: d.last ? 'You’ve got more in you.' : 'Tomorrow’s a fresh start.', good, text: fix };
}

// Videos behind "Need some motivation?". id is the part after v= in the YouTube address.
export const VIDEOS = [
  { id: 'mgmVOuLgFB0', title: 'Why Do We Fall' },
  { id: 'lsSC2vx7zFQ', title: 'How Bad Do You Want It?' },
];
