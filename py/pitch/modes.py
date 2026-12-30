"""What each kind of talk is judged on: section names, the words that signal a section, the checks, and what to say when one fails."""
import functools
import re


class rx:
    """A word pattern: whole words in Latin letters, plus Hindi script. Compiled on first use, which keeps start-up quick."""

    def __init__(self, latin, dev=""):
        self.source = rf"\b(?:{latin})\b" + (f"|{dev}" if dev else "")

    @functools.cached_property
    def pattern(self):
        return re.compile(self.source, re.I | re.A)

    def test(self, text):
        return self.pattern.search(text) is not None


FOLDS = [(re.compile(a, re.A), b) for a, b in [("a{2,}", "a"), ("ee|ii", "i"), ("oo|uu", "u"), ("chh", "ch"), ("ph", "f"), ("z", "j"), (r"\bhum(?=ne|ar|en|ko|\b)", "ham"), (r"\bpeh", "pah")]]


@functools.lru_cache(4096)
def both(text):
    """Romanised Hindi has no fixed spelling (banaya, banaaya; hazaar, hajaar), so match the text as written plus a folded copy.
    Hindi words in the patterns below use the folded form."""
    folded = text.lower()
    for a, b in FOLDS:
        folded = a.sub(b, folded)
    return f"{text}\n{folded}"


def has(unit, pattern):
    return pattern.test(both(unit["text"]))


# The digits and number words of English and Hindi.
NUM = rx(r'\d[\d,.]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|lakhs?|crores?|hajar|percent|half|tin|char|panch|che|chah|ath|nau|das|dus|gyarah|barah|pandrah|bis|tis|chalis|pachas|sattar|assi|nabbe|sau|karod|pratishat', r'[०-९]|लाख|करोड़|हज़ार|हजार|प्रतिशत|सौ')
MONEY = rx(r'rupees?|rs|inr|dollars?|usd|lakhs?|crores?|million|billion|\d+k|rupa?y?e|rupaye|rupay|karod', r'[₹$€£]|रुपये|करोड़|लाख')
TIME = rx(r'days?|weeks?|months?|quarters?|years?|since|january|february|march|april|june|july|august|september|october|november|december|20[2-3]\d|mahin\w*|sal|salon|hafte|hafton', r'महीने|साल|हफ्ते')
LEX = {
  'problem': [[rx(r'problems?|pain|struggl\w*|suffer\w*|wast(?:e|ed|es|ing)|los(?:e|es|ing)|frustrat\w*|broken|difficult|expensive|unable|cannot|can\'t|stuck|dikkat|pareshan\w*|samasya|mushkil|nuksan|barbad', r'समस्या|परेशान|दिक्कत|मुश्किल|नुकसान'), 2], [rx(r'every (?:day|year|month|week)|still|manual(?:ly)?|because|har (?:din|sal|mahine)|today|interviewed|spoke (?:to|with)|bat ki|puch?a'), 0.7]],
  'solution': [[rx(r'solution|solves?|we (?:built|build|made|created|developed)|our (?:app|platform|product|tool|system|device|software)|introducing|hamar[ai] (?:app|platform|product|device)|bana(?:ya|yi|ye|i|e)|taiyar ki\w*|samadhan', r'समाधान|बनाया|बनाई|हमारा ऐप|हमारी ऐप'), 2], [rx(r'automatic\w*|scans?|works? by|using|connects?|predicts?|one tap|simply|unlike|instead of|features?'), 0.9]],
  'market': [[rx(r'market|tam|sam|som|industry|opportunity|segment|bajar|market size', r'बाज़ार|बाजार|मार्केट'), 2.2], [rx(r'billion|there are|worldwide|across india|globally|growing at|cagr'), 1]],
  'traction': [[rx(r'traction|paying|pilots?|sign(?:ed)? ?ups?|active users?|repeat|retention|launched|grew|growth|month on month|waitlist|orders|already (?:have|using)|abhi tak|ab tak|grahak\w*|kharid\w*|badh rah\w*|sold|doubled|tripled', r'अब तक|ग्राहक|खरीद|बढ़ रह'), 2], [rx(r'users?|customers?|shops? (?:use|pay)|revenue|sales|so far|pich[ae]?le|last (?:month|quarter|year)|in (?:the )?(?:last|past)'), 1]],
  'model': [[rx(r'business model|we charge|charge|subscription|commission|per (?:month|user|order|shop|seat|transaction)|pricing|margins?|we (?:make|earn) money|unit economics|freemium|kamate|kamai|kamate hain', r'कमीशन|सब्सक्रिप्शन'), 2.2]],
  'team': [[rx(r'team|co-?founders?|my name is|i am an? |i\'m an? |years of experience|previously|worked (?:at|in|for)|engineers?|advisors?|background|mera nam|kam kiya|anubhav', r'टीम|मेरा नाम'), 2]],
  'ask': [[rx(r'raising|raise|seeking|asking for|we (?:need|are looking for)|looking for|investment|invest|funding|seed round|equity|chahi?y?e|chahte|nivesh', r'निवेश|चाहिए|फंडिंग'), 2.2], [rx(r'will use|use (?:this|the) (?:money|fund\w*)|runway|join us|help us|to hire|jisse|karenge|lagaye?nge', r'जिससे|करेंगे'), 1.2]],
}

CHECKS = {
  'Problem': [
    ['States a problem', lambda c: c.find('problem'), 'Start with one sentence on what goes wrong today, before you mention your product.'],
    ['Says who has it', lambda c: c.find('problem', rx(r'farmers?|shops?|shopkeepers?|students?|patients?|doctors?|teachers?|parents?|women|men|people|owners?|founders?|teams?|companies|businesses|sellers?|drivers?|workers?|kisan\w*|dukandar\w*|customers?|stores?|hospitals?|schools?|restaurants?|log|logon|chatr\w*|marij\w*|parivar\w*|mahila\w*', r'किसान|दुकानदार|लोग|छात्र')), 'Name the exact person with the problem in one phrase, such as “small grocery shop owners in tier-2 cities”.'],
    ['Puts a number on it', lambda c: c.find('problem', NUM), 'Add what the problem costs that person: rupees, hours or orders lost per week.'],
    ['Gives proof', lambda c: c.find('problem', rx(r'survey\w*|interview\w*|spoke|talked|asked|visited|study|studies|report\w*|according|research|data|found that|bat ki|puch?a', r'सर्वे|बात की')) or c.find('hook', rx(r'survey\w*|interview\w*|spoke|visited|asked')), 'Say how you know it is real: “we interviewed 40 owners and 31 said the same thing”.'],
  ],
  'Solution': [
    ['Says what you built', lambda c: c.find('solution'), 'Say what you built in one plain sentence.'],
    ['Explains how it works', lambda c: c.find('solution', rx(r'using|uses?|by|through|scans?|automatic\w*|connects?|predicts?|sends?|tracks?|tells?|app|whatsapp|camera|sensors?|ai|model|se|karta|karti|batat[aie]|bhejt[aie]', r'ऐप|से')), 'Add one plain sentence on how it works, from what the user does to what they get.'],
    ['Beats the alternative', lambda c: c.find('solution', rx(r'unlike|instead|better|faster|cheaper|compared|than|only one|no other|without|alternative\w*|competitors?|others?|sast[aie]|behtar|bina|tej', r'बेहतर|सस्ता')), 'Name what people use today and say why yours beats it.'],
    ['Puts a number on the benefit', lambda c: c.find('solution', NUM), 'Quantify the gain: “cuts stock-outs by 30%” beats “reduces stock-outs”.'],
  ],
  'Traction': [
    ['Names a real metric', lambda c: c.find('traction', rx(r'paying|users?|customers?|revenue|orders?|pilots?|shops?|stores?|downloads?|sign ?ups?|sales|retention|mrr|arr|waitlist|clients?|dukan\w*|grahak\w*', r'ग्राहक|यूज़र|दुकान')), 'Name one metric that shows use or payment: paying customers, revenue or weekly active users.'],
    ['Gives the number', lambda c: c.find('traction', NUM), 'Replace “people are interested” with a count, even a small one.'],
    ['Gives the period', lambda c: c.find('traction', TIME), 'Say over what period you got that number, such as “in the last 8 weeks”.'],
    ['Shows the trend', lambda c: c.find('traction', rx(r'grew|grow\w*|doubled|tripled|increas\w*|up from|from .{1,24} to|month on month|week on week|every (?:week|month)|badh\w*|dug[u]?na|pahle (?:sirf|bas|keval)', r'बढ़|दोगुना')), 'Show direction: “from 12 to 40 shops in two months”.'],
  ],
  'Ask': [
    ['Makes a clear ask', lambda c: c.find('ask'), 'End with one clear request. Without it, the listener does not know what to do next.'],
    ['States the amount', lambda c: c.find('ask', MONEY), 'State the exact amount you want to raise.'],
    ['Says how it will be used', lambda c: c.find('ask', rx(r'hir(?:e|ing)|to higher|use|used|spend|build|expand|marketing|engineers?|sales|team|launch|inventory|develop\w*|karenge|lagaye?nge|kharch', r'करेंगे')), 'Split the money into two or three uses, such as “60% engineers, 40% sales”.'],
    ['Ties it to a milestone', lambda c: c.find('ask', rx(r'reach|months|runway|by (?:the end|next|20)|milestone|goal|target|until|get to|within|pahunch\w*|tak|lakshya', r'तक|महीने')), 'Say what the money gets you to: “500 paying shops in 12 months”.'],
  ],
}

SAY = rx(r'hir(?:e|ing)|call|meeting|demo|trial|pilot|sign|book|visit|email|order|buy|start|kharid\w*|milte|milna')
WHEN = rx(r'days?|weeks?|months?|today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|next|this (?:week|month)|by|kal|aj|agle|hafte')
YOU = rx(r'you|your|yours|ap|apk[aeio]|apko', r'आप')
DID = rx(r'i (?:led|built|made|created|designed|wrote|started|set up|organi[sz]ed|proposed|decided|spoke|talked|asked|fixed|managed|ran|analy[sz]ed|planned|suggested|took|trained|called|rebuilt|changed)|maine|mene|my (?:job|part|role) was', r'मैंने')
UP = rx(r'increas\w*|reduc\w*|sav(?:ed|ing)|grew|cut|improv\w*|doubled|tripled|faster|won|deliver\w*|finished|on time|badh\w*|kam ho\w*')

  # [label, test, what to do]. A test returns the line that proves it, so every score can be traced to words.
SALES = {
  'Need': [
    ['Names the customer’s problem', lambda c: c.find('problem'), 'Open with the problem the buyer already feels, before you mention your product.'],
    ['Speaks to the listener', lambda c: c.find('problem', YOU) or c.find('hook', YOU), 'Say “you” and “your team”. A buyer listens for themselves.'],
    ['Puts a cost on it', lambda c: c.find('problem', NUM), 'Say what the problem costs them each week in money or hours.'],
    ['Gives proof', lambda c: c.find('problem', rx(r'survey\w*|told us|customers? (?:say|said|tell)|spoke|asked|found|data|report\w*|bat ki')), 'Quote one customer who had the same problem.'],
  ],
  'Offer': [
    ['Says what you sell', lambda c: c.find('solution'), 'Say what you sell in one plain sentence.'],
    ['Explains how it works', lambda c: c.find('solution', rx(r'using|uses?|by|through|scans?|automatic\w*|connects?|sends?|tracks?|app|tool|you (?:just|only|get)|se|karta|karti')), 'Walk through what they do and what they get, in one sentence.'],
    ['Beats what they use today', lambda c: c.find('solution', rx(r'unlike|instead|better|faster|cheaper|compared|than|without|only one|sast[aie]|behtar|bina')), 'Name what they use today and the one thing yours does better.'],
    ['Puts a number on the gain', lambda c: c.find('solution', NUM), 'Give the gain as a number: “saves four hours a week”.'],
  ],
  'Proof': [
    ['Names a customer or result', lambda c: c.find('traction'), 'Name one customer and what changed for them.'],
    ['Gives the number', lambda c: c.find('traction', NUM), 'Add the figure: how many customers, how much saved.'],
    ['Gives the period', lambda c: c.find('traction', TIME), 'Say how long it took, such as “in the first month”.'],
    ['Shows before and after', lambda c: c.find('traction', rx(r'from .{1,24} to|before|after|used to|now|up from|down from|pahle|ab')), 'Show the change: “from three days to one hour”.'],
  ],
  'Next step': [
    ['Asks for something', lambda c: c.find('ask'), 'Finish with one request. A pitch without one ends in “send me an email”.'],
    ['Names the exact step', lambda c: c.find('ask', SAY), 'Ask for one small step: a 20-minute demo or a two-week trial.'],
    ['Says when', lambda c: c.find('ask', WHEN), 'Offer a day: “Can we do Thursday at eleven?”'],
    ['Lowers the risk', lambda c: c.find('ask', rx(r'free|cancel|refund|guarantee|no contract|trial|pilot|without paying|muft')) or c.find('model', rx(r'free|cancel|refund|guarantee|no contract|trial')), 'Remove one risk: free trial, no contract or money back.'],
  ],
}
INTERVIEW = {
  'Situation': [
    ['Sets the scene', lambda c: c.find('problem'), 'Start with one sentence on where you were and what was going wrong.'],
    ['Says what was at stake', lambda c: c.find('problem', rx(r'deadline|losing|lost|risk|complain\w*|late|behind|budget|customers?|client|target|only|urgent|problem|dikkat')), 'Say what would have happened if nobody had fixed it.'],
    ['Gives a size', lambda c: c.find('problem', NUM), 'Give the scale: team size, budget, number of customers or days left.'],
    ['Gets there quickly', lambda c: c.early('problem', 25), 'Reach the story within 25 seconds. Cut the background.'],
  ],
  'Action': [
    ['Says what you did', lambda c: c.find('solution'), 'Describe the steps you took.'],
    ['Says “I”, not only “we”', lambda c: c.find('solution', DID), 'Say “I” for your own part. “We” hides what you did.'],
    ['Gives the steps in order', lambda c: c.find('solution', rx(r'first|then|after that|next|second|finally|pahle|phir|uske bad')), 'Use “first” and “then” so the listener can follow the steps.'],
    ['Explains the choice', lambda c: c.find('solution', rx(r'because|so that|decided|chose|instead|reason|kyunki|taki')), 'Say why you chose that way. It shows judgement.'],
  ],
  'Result': [
    ['Says how it ended', lambda c: c.find('traction'), 'End the story with what changed.'],
    ['Gives the number', lambda c: c.find('traction', NUM), 'Put a number on the result, even a rough one.'],
    ['Shows improvement', lambda c: c.find('traction', UP), 'Say what got better, faster or cheaper.'],
    ['Says what you learned', lambda c: c.any(rx(r'learn(?:ed|t)|taught me|since then|now i|next time|sikh\w*')), 'Add one sentence on what you do differently now.'],
  ],
  'Fit': [
    ['Links to this job', lambda c: c.find('ask'), 'Close by linking the story to the job you want.'],
    ['Names the company or role', lambda c: c.find('ask', rx(r'role|position|company|team|job|your')), 'Name the role and one thing the company does.'],
    ['Says what you will bring', lambda c: c.find('ask', rx(r'bring|help|contribute|can|will|build|improve|madad')), 'Say what you would do for them in the first months.'],
    ['Gives your background', lambda c: c.find('team'), 'Give your background in one sentence: role, years, field.'],
  ],
}
TALK = {
  'Main point': [
    ['States one main point', lambda c: c.find('problem'), 'Say your main point in one sentence that starts “The point is”.'],
    ['States it early', lambda c: c.early('problem', 60), 'Move the main point into the first minute.'],
    ['Says why it matters', lambda c: c.any(rx(r'matters?|important|because|why|zaruri|jaruri|isliye|kyunki')), 'Say why this audience should care.'],
    ['Comes back to it', lambda c: c.twice('problem'), 'Repeat the main point once near the end, in the same words.'],
  ],
  'Evidence': [
    ['Gives evidence', lambda c: c.find('market'), 'Back the point with one fact and where it comes from.'],
    ['Uses a number', lambda c: c.any(NUM), 'Add one number people can repeat afterwards.'],
    ['Names the source', lambda c: c.any(rx(r'according|study|studies|research\w*|report\w*|survey\w*|university|found')), 'Name the source of your fact.'],
    ['Makes the number concrete', lambda c: c.any(rx(r'that is|that\'s|like|equal|every|one in|enough to|yani|jaise')), 'Turn the number into something people can picture.'],
  ],
  'Example': [
    ['Gives an example', lambda c: c.find('traction'), 'Add one example. People remember stories longer than claims.'],
    ['Has a person in it', lambda c: c.find('traction', rx(r'i|my|he|she|friend|mother|father|uncle|teacher|student|customer|woman|man|mera|meri|dost')), 'Put one person in the example and give them a goal.'],
    ['Has a time or place', lambda c: c.find('traction', rx(r'when|last|once|day|year|in|at|ek bar|din|sal')), 'Say when or where it happened.'],
    ['Compares two things', lambda c: c.any(rx(r'unlike|instead|before|after|than|but|however|lekin|magar')), 'Show a contrast: before and after, or them and us.'],
  ],
  'Takeaway': [
    ['Ends with a takeaway', lambda c: c.find('ask'), 'End with one sentence you want people to repeat.'],
    ['Asks for an action', lambda c: c.find('ask', rx(r'try|start|stop|go|ask|call|remember|do|join|share|think|karo|kijiye|yad rakh\w*')), 'Give the audience one thing to do today.'],
    ['Speaks to the audience', lambda c: c.find('ask', YOU), 'Use “you” in the last sentence.'],
    ['Signals the end', lambda c: c.find('ask', rx(r'finally|in conclusion|to sum up|so remember|the last|in the end|thank you|akhir\w*|dhanyavad')), 'Signal the close so people know to listen.'],
  ],
}

Q = {
  'Problem': ['What problem are you solving?', 'Who has this problem, and will they pay to fix it?', 'What does this cost them today?', 'How do you know the problem is real?'],
  'Solution': ['What have you built?', 'How does it work?', 'What do people use now, and why would they switch?', 'How much better is it?'],
  'Traction': ['Is anyone using it?', 'How many customers do you have?', 'How long did that take?', 'Is it growing?'],
  'Ask': ['What do you want from me?', 'How much are you raising?', 'What will you spend it on?', 'What will this money prove?'],
  'Need': ['Why should I care?', 'How does this apply to us?', 'What is this costing us?', 'Who else has this problem?'],
  'Offer': ['What are you selling?', 'How does it work?', 'We already use something else. Why change?', 'What do we gain?'],
  'Proof': ['Who else uses this?', 'What results do they get?', 'How long before we see a result?', 'What was it like before?'],
  'Next step': ['What happens next?', 'What do you need from us?', 'When could we start?', 'What if it does not work for us?'],
  'Situation': ['What was the situation?', 'Why did it matter?', 'How big was this?', 'Can you get to the point?'],
  'Action': ['What did you do?', 'What was your part, and what was the team’s?', 'What did you do first?', 'Why did you choose that?'],
  'Result': ['How did it turn out?', 'Can you put a number on that?', 'What improved?', 'What would you do differently?'],
  'Fit': ['Why do you want this job?', 'What do you know about us?', 'What would you do in your first 90 days?', 'Tell me about yourself.'],
  'Main point': ['What is your point?', 'Where is this going?', 'Why should we care?', 'What did you want us to remember?'],
  'Evidence': ['How do you know?', 'Do you have a figure?', 'Where does that come from?', 'What does that number mean in practice?'],
  'Example': ['Can you give an example?', 'Who did this happen to?', 'When was this?', 'Compared with what?'],
  'Takeaway': ['So what should we do?', 'What is one thing I can do today?', 'What does this mean for me?', 'Is that the end?'],
}
ASKED = {  # asked almost every time, whatever you covered
  'pitch': [['What stops a bigger company from copying this?', 'Name what gets harder to copy as you grow: data, contracts, habits or price.'], ['How will you keep the customers you have?', 'Start with growth, then risk: “Customers order more every month, and here is why they stay.”']],
  'sales': [['Can you do it for less?', 'Hold the price and change the scope. Offer a smaller start, not a discount.'], ['Can you send me something by email?', 'Agree, then ask for a date: “I will send it today. Can we talk on Thursday?”']],
  'interview': [['What is your biggest weakness?', 'Name a real one, what you changed, and the result.'], ['Do you have any questions for us?', 'Ask what a good first six months looks like in this role.']],
  'talk': [['What would change your mind?', 'Name the fact that would prove you wrong. It makes the rest more believable.'], ['Does this work everywhere?', 'Say where it does not, before someone else does.']],
}

ILEX = {
  'problem': [[rx(r'situation|challenge|at the time|when i was|we (?:were|had)|our team|there was|deadline|project|problem|client was|behind|us samay|dikkat'), 2]],
  'solution': [[DID, 2.4], [rx(r'then i|so i|first|decided|after that|phir'), 1]],
  'traction': [[rx(r'as a result|result|outcome|in the end|ended up|won|learn(?:ed|t)|delivered|we (?:finished|launched|hit)|natija'), 2.2], [UP, 1.6]],
  'team': [(rx(r'my name is|i am an? |i\'m an? |i have (?:been|worked)|years of|studied|degree|graduat\w*|background|currently|mera nam|experience'), 2)],
  'ask': [(rx(r'this role|this (?:job|position|company)|your (?:company|team|product)|excited|contribute|join|why i|i want to|looking for|i would love'), 2)],
}
TLEX = {
  'problem': [(rx(r'the point|main (?:idea|point)|my point|today i|i want to (?:talk|show|share)|this is about|the (?:truth|problem|question) is|what matters|baat yah hai|aj main'), 2)],
  'solution': [[rx(r'because|that means|which means|the way|works?|first|second|third|step|reason|how|kyunki|matlab'), 1.4]],
  'market': [[rx(r'study|studies|research\w*|according|survey\w*|scientists?|university|report\w*|data|percent|statistics'), 2.4], [NUM, 0.4]],
  'traction': [[rx(r'for example|for instance|imagine|when i|one day|once|story|let me tell|last (?:year|week|month)|i remember|jaise|ek bar|man lo'), 2.4]],
  'ask': [(rx(r'so remember|in conclusion|to sum up|finally|takeaway|lesson|next time|i want you to|thank you|if you (?:take|remember)|go and|try this|yad rakh\w*|dhanyavad', r'धन्यवाद'), 2.4)],
}
SLEX = {**{k: v for k, v in LEX.items() if k != 'market'}, 'ask': [[rx(r'next step|book|schedule|sign up|get started|start (?:with|a|your|on)|can we|shall we|would you|let\'s|demo|trial|call you|meet(?:ing)?|this week|next week|interested|milte|try it'), 2.4]]}

# What to say when a check fails: one sentence per check, with blanks to fill. None means the fix is not a sentence.
# tests/test_pitch.py proves that adding these lines really does pass the checks.
SAY_IT = {
    "Problem": ["[Who] cannot [do what] today.", "This hurts [the exact people, such as small shop owners].", "It costs them [number] rupees every [week].", "We asked [number] of them, and [number] said the same."],
    "Solution": ["We built [product].", "It works by [what the user does and what they get].", "Unlike [what they use today], it [the one thing you do better].", "It saves [number] hours a [week]."],
    "Traction": ["Paying customers already use it.", "We have [number] of them.", "That took [number] weeks.", "It is up from [number]."],
    "Ask": ["We are raising money.", "The round is [number] rupees.", "We will use it to hire [who] and build [what].", "It gets us to [goal] within [number] months."],
    "Need": ["The problem is [what goes wrong].", "You told me it slows your team down.", "It costs you [number] hours a [week].", "[Customer] told us the same thing."],
    "Offer": ["Our product [does what].", "You just [do one thing], and it [gives the result].", "Unlike [what you use now], it [the one thing it does better].", "It saves you [number] hours a [week]."],
    "Proof": ["[Customer] is already using it.", "They cut [what] by [number] percent.", "It took [number] weeks.", "Before, it was [how it was]. Now it is [how it is]."],
    "Next step": ["Can we take one next step?", "I suggest a short demo for your team.", "Would [day] next week work?", "You can start with a free trial and cancel at any time."],
    "Situation": ["At the time, [what was going wrong].", "The risk was losing [what].", "It affected [number] [people or orders].", None],
    "Action": ["So I [what you did].", "I decided to [your own part].", "First, I [step]. Then I [step].", "I chose that because [reason]."],
    "Result": ["As a result, [what changed].", "That was [number] [what].", "It improved from [before] to [after].", "I learned to [what you do differently now]."],
    "Fit": ["That is why this role interests me.", "Your team [one thing the company does].", "I can help with [what you would do first].", "I have worked in [field] for [number] years."],
    "Main point": ["The point is [one sentence].", None, "This matters because [what changes for the listener].", "So, once more, the point is [the same words]."],
    "Evidence": ["A study found that [fact].", "That is [number] in every hundred.", "The source is [name], a report from [year].", "That is like [something people can picture]."],
    "Example": ["For example, [one person] [did what].", "My friend [name] wanted to [goal].", "It happened last [week, month or year].", "Before, [how it was]. After, [how it changed]."],
    "Takeaway": ["So remember [one sentence].", "Try [one small thing] today.", "You can [what they can do now].", "Finally, [your last line]."],
}

EXTRA = {"other": "Other", "skip": "Leave out"}


def mode(name, labels, lex, checks, share):
    looks = ["problem", "market" if "Example" in checks else "solution", "traction", "ask"]
    return {"name": name, "labels": {**labels, **EXTRA}, "lex": lex, "checks": checks, "share": share, "order": list(labels),
            "criteria": [*checks, "Delivery"], "at": dict(zip(checks, looks))}  # at: the section each criterion looks at


MODES = {
    "pitch": mode("Startup pitch", {"hook": "Hook", "problem": "Problem", "solution": "Solution", "market": "Market", "traction": "Traction", "model": "Business model", "team": "Team", "ask": "Ask"}, LEX, CHECKS,
                  {"hook": 0.08, "problem": 0.17, "solution": 0.22, "market": 0.1, "traction": 0.16, "model": 0.1, "team": 0.08, "ask": 0.09}),
    "sales": mode("Sales pitch", {"hook": "Opening", "problem": "Need", "solution": "Offer", "traction": "Proof", "model": "Price", "team": "Who we are", "ask": "Next step"}, SLEX, SALES,
                  {"hook": 0.08, "problem": 0.24, "solution": 0.26, "traction": 0.18, "model": 0.08, "ask": 0.12}),
    "interview": mode("Interview answer", {"hook": "Opening", "team": "Background", "problem": "Situation", "solution": "Action", "traction": "Result", "ask": "Fit"}, ILEX, INTERVIEW,
                      {"problem": 0.2, "solution": 0.42, "traction": 0.2, "ask": 0.1}),
    "talk": mode("Talk or video", {"hook": "Opening", "problem": "Main point", "solution": "Explanation", "market": "Evidence", "traction": "Example", "ask": "Takeaway"}, TLEX, TALK,
                 {"hook": 0.08, "problem": 0.12, "solution": 0.36, "market": 0.12, "traction": 0.2, "ask": 0.1}),
}
