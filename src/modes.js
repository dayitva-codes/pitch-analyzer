// What each kind of talk is judged on: section names, the words that signal a section, checks, and the questions a gap invites.
export const rx = (latin, dev) => new RegExp(`\\b(?:${latin})\\b${dev ? `|${dev}` : ''}`, 'i');
// Romanised Hindi has no fixed spelling (banaya, banaaya; hazaar, hajaar). Match the text as written plus a folded copy; Hindi words below use the folded form.
const fold = (s) => s.toLowerCase().replace(/a{2,}/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/chh/g, 'ch').replace(/ph/g, 'f').replace(/z/g, 'j').replace(/\bhum(?=ne|ar|en|ko|\b)/g, 'ham').replace(/\bpeh/g, 'pah');
export const has = (u, re) => re.test((u.hay ??= `${u.text}\n${fold(u.text)}`));
export const NUM = rx('\\d[\\d,.]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|lakhs?|crores?|hajar|percent|half|tin|char|panch|che|chah|ath|nau|das|dus|gyarah|barah|pandrah|bis|tis|chalis|pachas|sattar|assi|nabbe|sau|karod|pratishat', '[०-९]|लाख|करोड़|हज़ार|हजार|प्रतिशत|सौ');
const MONEY = rx('rupees?|rs|inr|dollars?|usd|lakhs?|crores?|million|billion|\\d+k|rupa?y?e|rupaye|rupay|karod', '[₹$€£]|रुपये|करोड़|लाख');
const TIME = rx('days?|weeks?|months?|quarters?|years?|since|january|february|march|april|june|july|august|september|october|november|december|20[2-3]\\d|mahin\\w*|sal|salon|hafte|hafton', 'महीने|साल|हफ्ते');
const LEX = {
  problem: [[rx('problems?|pain|struggl\\w*|suffer\\w*|wast(?:e|ed|es|ing)|los(?:e|es|ing)|frustrat\\w*|broken|difficult|expensive|unable|cannot|can\'t|stuck|dikkat|pareshan\\w*|samasya|mushkil|nuksan|barbad', 'समस्या|परेशान|दिक्कत|मुश्किल|नुकसान'), 2], [rx('every (?:day|year|month|week)|still|manual(?:ly)?|because|har (?:din|sal|mahine)|today|interviewed|spoke (?:to|with)|bat ki|puch?a'), 0.7]],
  solution: [[rx('solution|solves?|we (?:built|build|made|created|developed)|our (?:app|platform|product|tool|system|device|software)|introducing|hamar[ai] (?:app|platform|product|device)|bana(?:ya|yi|ye|i|e)|taiyar ki\\w*|samadhan', 'समाधान|बनाया|बनाई|हमारा ऐप|हमारी ऐप'), 2], [rx('automatic\\w*|scans?|works? by|using|connects?|predicts?|one tap|simply|unlike|instead of|features?'), 0.9]],
  market: [[rx('market|tam|sam|som|industry|opportunity|segment|bajar|market size', 'बाज़ार|बाजार|मार्केट'), 2.2], [rx('billion|there are|worldwide|across india|globally|growing at|cagr'), 1]],
  traction: [[rx('traction|paying|pilots?|sign(?:ed)? ?ups?|active users?|repeat|retention|launched|grew|growth|month on month|waitlist|orders|already (?:have|using)|abhi tak|ab tak|grahak\\w*|kharid\\w*|badh rah\\w*|sold|doubled|tripled', 'अब तक|ग्राहक|खरीद|बढ़ रह'), 2], [rx('users?|customers?|shops? (?:use|pay)|revenue|sales|so far|pich[ae]?le|last (?:month|quarter|year)|in (?:the )?(?:last|past)'), 1]],
  model: [[rx('business model|we charge|charge|subscription|commission|per (?:month|user|order|shop|seat|transaction)|pricing|margins?|we (?:make|earn) money|unit economics|freemium|kamate|kamai|kamate hain', 'कमीशन|सब्सक्रिप्शन'), 2.2]],
  team: [[rx('team|co-?founders?|my name is|i am an? |i\'m an? |years of experience|previously|worked (?:at|in|for)|engineers?|advisors?|background|mera nam|kam kiya|anubhav', 'टीम|मेरा नाम'), 2]],
  ask: [[rx('raising|raise|seeking|asking for|we (?:need|are looking for)|looking for|investment|invest|funding|seed round|equity|chahi?y?e|chahte|nivesh', 'निवेश|चाहिए|फंडिंग'), 2.2], [rx('will use|use (?:this|the) (?:money|fund\\w*)|runway|join us|help us|to hire|jisse|karenge|lagaye?nge', 'जिससे|करेंगे'), 1.2]],
};

const CHECKS = {
  Problem: [
    ['States a problem', (c) => c.find('problem')],
    ['Says who has it', (c) => c.find('problem', rx('farmers?|shops?|shopkeepers?|students?|patients?|doctors?|teachers?|parents?|women|men|people|owners?|founders?|teams?|companies|businesses|sellers?|drivers?|workers?|kisan\\w*|dukandar\\w*|customers?|stores?|hospitals?|schools?|restaurants?|log|logon|chatr\\w*|marij\\w*|parivar\\w*|mahila\\w*', 'किसान|दुकानदार|लोग|छात्र')), 'Name the exact person with the problem in one phrase, such as “small grocery shop owners in tier-2 cities”.'],
    ['Puts a number on it', (c) => c.find('problem', NUM), 'Add what the problem costs that person: rupees, hours or orders lost per week.'],
    ['Gives proof', (c) => c.find('problem', rx('survey\\w*|interview\\w*|spoke|talked|asked|visited|study|studies|report\\w*|according|research|data|found that|bat ki|puch?a', 'सर्वे|बात की')) || c.find('hook', rx('survey\\w*|interview\\w*|spoke|visited|asked')), 'Say how you know it is real: “we interviewed 40 owners and 31 said the same thing”.'],
  ],
  Solution: [
    ['Says what you built', (c) => c.find('solution')],
    ['Explains how it works', (c) => c.find('solution', rx('using|uses?|by|through|scans?|automatic\\w*|connects?|predicts?|sends?|tracks?|tells?|app|whatsapp|camera|sensors?|ai|model|se|karta|karti|batat[aie]|bhejt[aie]', 'ऐप|से')), 'Add one plain sentence on how it works, from what the user does to what they get.'],
    ['Beats the alternative', (c) => c.find('solution', rx('unlike|instead|better|faster|cheaper|compared|than|only one|no other|without|alternative\\w*|competitors?|others?|sast[aie]|behtar|bina|tej', 'बेहतर|सस्ता')), 'Name what people use today and say why yours beats it.'],
    ['Puts a number on the benefit', (c) => c.find('solution', NUM), 'Quantify the gain: “cuts stock-outs by 30%” beats “reduces stock-outs”.'],
  ],
  Traction: [
    ['Names a real metric', (c) => c.find('traction', rx('paying|users?|customers?|revenue|orders?|pilots?|shops?|stores?|downloads?|sign ?ups?|sales|retention|mrr|arr|waitlist|clients?|dukan\\w*|grahak\\w*', 'ग्राहक|यूज़र|दुकान')), 'Name one metric that shows use or payment: paying customers, revenue or weekly active users.'],
    ['Gives the number', (c) => c.find('traction', NUM), 'Replace “people are interested” with a count, even a small one.'],
    ['Gives the period', (c) => c.find('traction', TIME), 'Say over what period you got that number, such as “in the last 8 weeks”.'],
    ['Shows the trend', (c) => c.find('traction', rx('grew|grow\\w*|doubled|tripled|increas\\w*|up from|from .{1,24} to|month on month|week on week|every (?:week|month)|badh\\w*|dug[u]?na|pahle (?:sirf|bas|keval)', 'बढ़|दोगुना')), 'Show direction: “from 12 to 40 shops in two months”.'],
  ],
  Ask: [
    ['Makes a clear ask', (c) => c.find('ask'), 'End with one clear request. Without it, the listener does not know what to do next.'],
    ['States the amount', (c) => c.find('ask', MONEY), 'State the exact amount you want to raise.'],
    ['Says how it will be used', (c) => c.find('ask', rx('hir(?:e|ing)|to higher|use|used|spend|build|expand|marketing|engineers?|sales|team|launch|inventory|develop\\w*|karenge|lagaye?nge|kharch', 'करेंगे')), 'Split the money into two or three uses, such as “60% engineers, 40% sales”.'],
    ['Ties it to a milestone', (c) => c.find('ask', rx('reach|months|runway|by (?:the end|next|20)|milestone|goal|target|until|get to|within|pahunch\\w*|tak|lakshya', 'तक|महीने')), 'Say what the money gets you to: “500 paying shops in 12 months”.'],
  ],
};


const SAY = rx('hir(?:e|ing)|call|meeting|demo|trial|pilot|sign|book|visit|email|order|buy|start|kharid\\w*|milte|milna');
const WHEN = rx('days?|weeks?|months?|today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|next|this (?:week|month)|by|kal|aj|agle|hafte');
const YOU = rx('you|your|yours|ap|apk[aeio]|apko', 'आप');
const DID = rx('i (?:led|built|made|created|designed|wrote|started|set up|organi[sz]ed|proposed|decided|spoke|talked|asked|fixed|managed|ran|analy[sz]ed|planned|suggested|took|trained|called|rebuilt|changed)|maine|mene|my (?:job|part|role) was', 'मैंने');
const UP = rx('increas\\w*|reduc\\w*|sav(?:ed|ing)|grew|cut|improv\\w*|doubled|tripled|faster|won|deliver\\w*|finished|on time|badh\\w*|kam ho\\w*');

// [label, test, what to do]. A test returns the line that proves it, so every score can be traced to words.
const SALES = {
  Need: [
    ['Names the customer’s problem', (c) => c.find('problem'), 'Open with the problem the buyer already feels, before you mention your product.'],
    ['Speaks to the listener', (c) => c.find('problem', YOU) || c.find('hook', YOU), 'Say “you” and “your team”. A buyer listens for themselves.'],
    ['Puts a cost on it', (c) => c.find('problem', NUM), 'Say what the problem costs them each week in money or hours.'],
    ['Gives proof', (c) => c.find('problem', rx('survey\\w*|told us|customers? (?:say|said|tell)|spoke|asked|found|data|report\\w*|bat ki')), 'Quote one customer who had the same problem.'],
  ],
  Offer: [
    ['Says what you sell', (c) => c.find('solution'), 'Say what you sell in one plain sentence.'],
    ['Explains how it works', (c) => c.find('solution', rx('using|uses?|by|through|scans?|automatic\\w*|connects?|sends?|tracks?|app|tool|you (?:just|only|get)|se|karta|karti')), 'Walk through what they do and what they get, in one sentence.'],
    ['Beats what they use today', (c) => c.find('solution', rx('unlike|instead|better|faster|cheaper|compared|than|without|only one|sast[aie]|behtar|bina')), 'Name what they use today and the one thing yours does better.'],
    ['Puts a number on the gain', (c) => c.find('solution', NUM), 'Give the gain as a number: “saves four hours a week”.'],
  ],
  Proof: [
    ['Names a customer or result', (c) => c.find('traction'), 'Name one customer and what changed for them.'],
    ['Gives the number', (c) => c.find('traction', NUM), 'Add the figure: how many customers, how much saved.'],
    ['Gives the period', (c) => c.find('traction', TIME), 'Say how long it took, such as “in the first month”.'],
    ['Shows before and after', (c) => c.find('traction', rx('from .{1,24} to|before|after|used to|now|up from|down from|pahle|ab')), 'Show the change: “from three days to one hour”.'],
  ],
  'Next step': [
    ['Asks for something', (c) => c.find('ask'), 'Finish with one request. A pitch without one ends in “send me an email”.'],
    ['Names the exact step', (c) => c.find('ask', SAY), 'Ask for one small step: a 20-minute demo or a two-week trial.'],
    ['Says when', (c) => c.find('ask', WHEN), 'Offer a day: “Can we do Thursday at eleven?”'],
    ['Lowers the risk', (c) => c.find('ask', rx('free|cancel|refund|guarantee|no contract|trial|pilot|without paying|muft')) || c.find('model', rx('free|cancel|refund|guarantee|no contract|trial')), 'Remove one risk: free trial, no contract or money back.'],
  ],
};
const INTERVIEW = {
  Situation: [
    ['Sets the scene', (c) => c.find('problem'), 'Start with one sentence on where you were and what was going wrong.'],
    ['Says what was at stake', (c) => c.find('problem', rx('deadline|losing|lost|risk|complain\\w*|late|behind|budget|customers?|client|target|only|urgent|problem|dikkat')), 'Say what would have happened if nobody had fixed it.'],
    ['Gives a size', (c) => c.find('problem', NUM), 'Give the scale: team size, budget, number of customers or days left.'],
    ['Gets there quickly', (c) => c.early('problem', 25), 'Reach the story within 25 seconds. Cut the background.'],
  ],
  Action: [
    ['Says what you did', (c) => c.find('solution'), 'Describe the steps you took.'],
    ['Says “I”, not only “we”', (c) => c.find('solution', DID), 'Say “I” for your own part. “We” hides what you did.'],
    ['Gives the steps in order', (c) => c.find('solution', rx('first|then|after that|next|second|finally|pahle|phir|uske bad')), 'Use “first” and “then” so the listener can follow the steps.'],
    ['Explains the choice', (c) => c.find('solution', rx('because|so that|decided|chose|instead|reason|kyunki|taki')), 'Say why you chose that way. It shows judgement.'],
  ],
  Result: [
    ['Says how it ended', (c) => c.find('traction'), 'End the story with what changed.'],
    ['Gives the number', (c) => c.find('traction', NUM), 'Put a number on the result, even a rough one.'],
    ['Shows improvement', (c) => c.find('traction', UP), 'Say what got better, faster or cheaper.'],
    ['Says what you learned', (c) => c.any(rx('learn(?:ed|t)|taught me|since then|now i|next time|sikh\\w*')), 'Add one sentence on what you do differently now.'],
  ],
  Fit: [
    ['Links to this job', (c) => c.find('ask'), 'Close by linking the story to the job you want.'],
    ['Names the company or role', (c) => c.find('ask', rx('role|position|company|team|job|your')), 'Name the role and one thing the company does.'],
    ['Says what you will bring', (c) => c.find('ask', rx('bring|help|contribute|can|will|build|improve|madad')), 'Say what you would do for them in the first months.'],
    ['Gives your background', (c) => c.find('team'), 'Give your background in one sentence: role, years, field.'],
  ],
};
const TALK = {
  'Main point': [
    ['States one main point', (c) => c.find('problem'), 'Say your main point in one sentence that starts “The point is”.'],
    ['States it early', (c) => c.early('problem', 60), 'Move the main point into the first minute.'],
    ['Says why it matters', (c) => c.any(rx('matters?|important|because|why|zaruri|jaruri|isliye|kyunki')), 'Say why this audience should care.'],
    ['Comes back to it', (c) => c.twice('problem'), 'Repeat the main point once near the end, in the same words.'],
  ],
  Evidence: [
    ['Gives evidence', (c) => c.find('market'), 'Back the point with one fact and where it comes from.'],
    ['Uses a number', (c) => c.any(NUM), 'Add one number people can repeat afterwards.'],
    ['Names the source', (c) => c.any(rx('according|study|studies|research\\w*|report\\w*|survey\\w*|university|found')), 'Name the source of your fact.'],
    ['Makes the number concrete', (c) => c.any(rx('that is|that\'s|like|equal|every|one in|enough to|yani|jaise')), 'Turn the number into something people can picture.'],
  ],
  Example: [
    ['Gives an example', (c) => c.find('traction'), 'Add one example. People remember stories longer than claims.'],
    ['Has a person in it', (c) => c.find('traction', rx('i|my|he|she|friend|mother|father|uncle|teacher|student|customer|woman|man|mera|meri|dost')), 'Put one person in the example and give them a goal.'],
    ['Has a time or place', (c) => c.find('traction', rx('when|last|once|day|year|in|at|ek bar|din|sal')), 'Say when or where it happened.'],
    ['Compares two things', (c) => c.any(rx('unlike|instead|before|after|than|but|however|lekin|magar')), 'Show a contrast: before and after, or them and us.'],
  ],
  Takeaway: [
    ['Ends with a takeaway', (c) => c.find('ask'), 'End with one sentence you want people to repeat.'],
    ['Asks for an action', (c) => c.find('ask', rx('try|start|stop|go|ask|call|remember|do|join|share|think|karo|kijiye|yad rakh\\w*')), 'Give the audience one thing to do today.'],
    ['Speaks to the audience', (c) => c.find('ask', YOU), 'Use “you” in the last sentence.'],
    ['Signals the end', (c) => c.find('ask', rx('finally|in conclusion|to sum up|so remember|the last|in the end|thank you|akhir\\w*|dhanyavad')), 'Signal the close so people know to listen.'],
  ],
};

const Q = {
  Problem: ['What problem are you solving?', 'Who has this problem, and will they pay to fix it?', 'What does this cost them today?', 'How do you know the problem is real?'],
  Solution: ['What have you built?', 'How does it work?', 'What do people use now, and why would they switch?', 'How much better is it?'],
  Traction: ['Is anyone using it?', 'How many customers do you have?', 'How long did that take?', 'Is it growing?'],
  Ask: ['What do you want from me?', 'How much are you raising?', 'What will you spend it on?', 'What will this money prove?'],
  Need: ['Why should I care?', 'How does this apply to us?', 'What is this costing us?', 'Who else has this problem?'],
  Offer: ['What are you selling?', 'How does it work?', 'We already use something else. Why change?', 'What do we gain?'],
  Proof: ['Who else uses this?', 'What results do they get?', 'How long before we see a result?', 'What was it like before?'],
  'Next step': ['What happens next?', 'What do you need from us?', 'When could we start?', 'What if it does not work for us?'],
  Situation: ['What was the situation?', 'Why did it matter?', 'How big was this?', 'Can you get to the point?'],
  Action: ['What did you do?', 'What was your part, and what was the team’s?', 'What did you do first?', 'Why did you choose that?'],
  Result: ['How did it turn out?', 'Can you put a number on that?', 'What improved?', 'What would you do differently?'],
  Fit: ['Why do you want this job?', 'What do you know about us?', 'What would you do in your first 90 days?', 'Tell me about yourself.'],
  'Main point': ['What is your point?', 'Where is this going?', 'Why should we care?', 'What did you want us to remember?'],
  Evidence: ['How do you know?', 'Do you have a figure?', 'Where does that come from?', 'What does that number mean in practice?'],
  Example: ['Can you give an example?', 'Who did this happen to?', 'When was this?', 'Compared with what?'],
  Takeaway: ['So what should we do?', 'What is one thing I can do today?', 'What does this mean for me?', 'Is that the end?'],
};
const ASKED = { // asked almost every time, whatever you covered
  pitch: [['What stops a bigger company from copying this?', 'Name what gets harder to copy as you grow: data, contracts, habits or price.'], ['How will you keep the customers you have?', 'Start with growth, then risk: “Customers order more every month, and here is why they stay.”']],
  sales: [['Can you do it for less?', 'Hold the price and change the scope. Offer a smaller start, not a discount.'], ['Can you send me something by email?', 'Agree, then ask for a date: “I will send it today. Can we talk on Thursday?”']],
  interview: [['What is your biggest weakness?', 'Name a real one, what you changed, and the result.'], ['Do you have any questions for us?', 'Ask what a good first six months looks like in this role.']],
  talk: [['What would change your mind?', 'Name the fact that would prove you wrong. It makes the rest more believable.'], ['Does this work everywhere?', 'Say where it does not, before someone else does.']],
};
const w = (latin, dev, n = 2) => [[rx(latin, dev), n]];
const ILEX = {
  problem: [[rx('situation|challenge|at the time|when i was|we (?:were|had)|our team|there was|deadline|project|problem|client was|behind|us samay|dikkat'), 2]],
  solution: [[DID, 2.4], [rx('then i|so i|first|decided|after that|phir'), 1]],
  traction: [[rx('as a result|result|outcome|in the end|ended up|won|learn(?:ed|t)|delivered|we (?:finished|launched|hit)|natija'), 2.2], [UP, 1.6]],
  team: w('my name is|i am an? |i\'m an? |i have (?:been|worked)|years of|studied|degree|graduat\\w*|background|currently|mera nam|experience'),
  ask: w('this role|this (?:job|position|company)|your (?:company|team|product)|excited|contribute|join|why i|i want to|looking for|i would love'),
};
const TLEX = {
  problem: w('the point|main (?:idea|point)|my point|today i|i want to (?:talk|show|share)|this is about|the (?:truth|problem|question) is|what matters|baat yah hai|aj main'),
  solution: [[rx('because|that means|which means|the way|works?|first|second|third|step|reason|how|kyunki|matlab'), 1.4]],
  market: [[rx('study|studies|research\\w*|according|survey\\w*|scientists?|university|report\\w*|data|percent|statistics'), 2.4], [NUM, 0.4]],
  traction: [[rx('for example|for instance|imagine|when i|one day|once|story|let me tell|last (?:year|week|month)|i remember|jaise|ek bar|man lo'), 2.4]],
  ask: w('so remember|in conclusion|to sum up|finally|takeaway|lesson|next time|i want you to|thank you|if you (?:take|remember)|go and|try this|yad rakh\\w*|dhanyavad', 'धन्यवाद', 2.4),
};
const SLEX = { ...LEX, market: undefined, ask: [[rx('next step|book|schedule|sign up|get started|start (?:with|a|your|on)|can we|shall we|would you|let\'s|demo|trial|call you|meet(?:ing)?|this week|next week|interested|milte|try it'), 2.4]] };
const all = { other: 'Other', skip: 'Leave out' };
const mode = (name, labels, lex, checks, share) => ({ name, labels: { ...labels, ...all }, lex, checks, share, order: Object.keys(labels), criteria: [...Object.keys(checks), 'Delivery'],
  at: Object.fromEntries(Object.keys(checks).map((n, i) => [n, ['problem', checks.Example ? 'market' : 'solution', 'traction', 'ask'][i]])) }); // at: the section each criterion looks at
export const MODES = {
  pitch: mode('Startup pitch', { hook: 'Hook', problem: 'Problem', solution: 'Solution', market: 'Market', traction: 'Traction', model: 'Business model', team: 'Team', ask: 'Ask' }, LEX, CHECKS, { hook: 0.08, problem: 0.17, solution: 0.22, market: 0.1, traction: 0.16, model: 0.1, team: 0.08, ask: 0.09 }),
  sales: mode('Sales pitch', { hook: 'Opening', problem: 'Need', solution: 'Offer', traction: 'Proof', model: 'Price', team: 'Who we are', ask: 'Next step' }, SLEX, SALES, { hook: 0.08, problem: 0.24, solution: 0.26, traction: 0.18, model: 0.08, ask: 0.12 }),
  interview: mode('Interview answer', { hook: 'Opening', team: 'Background', problem: 'Situation', solution: 'Action', traction: 'Result', ask: 'Fit' }, ILEX, INTERVIEW, { problem: 0.2, solution: 0.42, traction: 0.2, ask: 0.1 }),
  talk: mode('Talk or video', { hook: 'Opening', problem: 'Main point', solution: 'Explanation', market: 'Evidence', traction: 'Example', ask: 'Takeaway' }, TLEX, TALK, { hook: 0.08, problem: 0.12, solution: 0.36, market: 0.12, traction: 0.2, ask: 0.1 }),
};
export const question = (criterion, i) => Q[criterion]?.[i];
export const asked = (m) => ASKED[m] || [];
