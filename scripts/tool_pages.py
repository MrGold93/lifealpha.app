"""Write the page of each free tool: one address for one calculator, with what the result means and what to do with it.

usage: python scripts/tool_pages.py          writes the pages
       python scripts/tool_pages.py --check  only says which pages differ from what this file would write

The calculators themselves are those of tools.html, copied from there, so that a change there reaches both. tools.js works them out.
The texts below are English. Their translations are in language-<code>.js, as for every page.
"""
import html, json, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
hub = (ROOT / "tools.html").read_text(encoding="utf-8")
icon = lambda path: f'<span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="{path}"/></svg></span>'
AUDIT, DAY = "M9 4h6v3H9zM7 5H5v15h14V5h-2M8 13l3 3 5-6", "M4 6h16v12H4zM8 6v12M12 6v12M16 6v12"
SHARE = icon("M12 15V4M8 8l4-4 4 4M5 13v7h14v-7")
areas = (("sleep", "Sleep", 52, 49), ("work", "Work", 45, 41), ("people", "Family and friends", 14, 9), ("learning", "Learning", 5, 2), ("screens", "Screens", 14, 23))
number = lambda name, value, label: f'<input type="number" name="{name}" value="{value}" min="0" max="168" step="0.5" inputmode="decimal" aria-label="{label}">'
audit = (f'<section class="card" id="audit"><h2>{icon(AUDIT)}Your guess against your count</h2>\n    <form id="auditForm" class="pairs"><b>Hours a week</b><b>Your guess</b><b>Counted</b>'
         + "".join(f"<span>{name}</span>" + number(key + "Guess", guess, name + ", your guess") + number(key + "Real", real, name + ", counted") for key, name, guess, real in areas)
         + '</form><div class="result" id="auditResult" role="status"></div></section>')
day = (f'<section class="card" id="day"><h2>{icon(DAY)}Your day in half hours</h2>\n    <div class="paints" id="dayPaints" role="group" aria-label="Activity"></div><div class="slots" id="daySlots"></div>'
       '<div class="result" id="dayResult" role="status"></div></section>')

# address, tool, name in lists, title, heading, lead, what the result tells you, what to do next, how it is calculated
PAGES = [
 ("productivity-assessment", "assessment", "Time assessment", "Free personal productivity test in two minutes", "Personal productivity test",
  "Six numbers about a usual week. You get a score, your weakest area and one first step. No account needed.",
  ["The score is the average of six areas: sleep, movement, work, people, learning and screens. An area below 60 is shown in orange.",
   "Good weeks need more than work. That is why sleep, movement and people count as much as the hours you work."],
  ["Take only the area named in the result. One change at a time is easier to keep.", "Make it your first goal in LifeAlpha, and see every day how close you are.", "Take the test again in a month."],
  "Every area gets up to 100 points, in proportion to its full mark. More than the mark gives no extra points. For work and screens, the points go down above the mark."),
 ("168-hour-week-calculator", "week", "168-hour week", "168-hour week calculator: what is left of your week", "168-hour week calculator",
  "Every week has 168 hours. Fill in where yours go and see what is left.",
  ["The hours left are the ones your list does not explain. If it is more than you feel you have, that time goes somewhere you have not named yet.",
   "Look at the hours a day too: 14 hours a week are two hours a day, enough for sport, a book or an evening with someone."],
  ["Give the hours left a purpose before the week starts. Two fixed times are enough.", "Compare your screens with the hours left. This is often the easiest time to move to something you care about more.", "Check the guess: log one real week, and come back with your own numbers."],
  "7 days of 24 hours make 168. Sleep and screens are entered for a day and multiplied by 7, everything else is for the week. What is left is 168 minus all of them."),
 ("screen-time-calculator", "screens", "Screen time", "Screen time calculator: days and books in a year", "Screen time calculator",
  "See what your hours on the phone and TV add up to in a year, and what you get back with a little less.",
  ["3 hours a day are 1,095 hours a year, or about 46 full days. Every square is one day of the year: orange is spent on screens, green is what you win back.",
   "Small changes count because they repeat. 30 minutes less a day are about 183 hours a year."],
  ["Look up your real number first: on an iPhone in Settings under Screen Time, on Android under Digital Wellbeing.", "Leave the phone in another room for the first hour of the evening.", "Decide what comes instead. An empty half hour soon fills with the phone again."],
  "Hours a day times 365 is the year. Divided by 24 it gives full days. The books are the hours you win back, divided by the hours you need for one book."),
 ("learning-hours-calculator", "learning", "Learning hours", "Learning hours calculator: what minutes a day become", "Learning hours calculator",
  "See how many hours a few minutes a day become in a year, and when you reach your goal.",
  ["30 minutes on five days a week are 130 hours a year. Every bar is one month, and the dashed line is your goal: green bars have reached it.",
   "A short session you keep is worth more than a long one you skip."],
  ["Tie it to something you do anyway, such as the first coffee or the way home.", "Choose the next book or lesson the evening before.", "Write down every session. A number that grows is a good reason to go on."],
  "Minutes a day times days a week times 52 weeks, divided by 60. The time to your goal assumes that you keep this pace."),
 ("productivity-calculator", "focus", "Focus", "Productivity calculator: hours of focus in your day", "Productivity calculator",
  "Working hours are not focused hours. See how many are left after meetings, messages and interruptions.",
  ["The result is the time for work that needs thinking. Eight hours with 3 hours of meetings and 8 interruptions leave less than 4.",
   "An interruption costs more than the minute it takes, because you also have to find your way back. That part is often the easiest to win."],
  ["Read messages at fixed times, for example at 11:00 and 16:00.", "Put the hardest task in the first block of the day without meetings.", "Move meetings next to each other, so that the rest of the day stays in one piece."],
  "Working hours minus meetings and messages, minus interruptions times the minutes you need to get back. Ten minutes is only a starting value: use your own."),
 ("work-life-balance-calculator", "balance", "Work-life balance", "Work-life balance calculator: your own hours", "Work-life balance calculator",
  "How many hours a week are yours after sleep, work, the way there and duties at home?",
  ["The hours for yourself hold everything else: family, friends, sport, hobbies and rest. The number below compares them with your work and duties.",
   "There is no perfect ratio. What matters is that these hours go to the people and things you would choose."],
  ["Put the most important hour of your own in the calendar first, such as dinner with the family or sport.", "Combine: a walk with a friend is movement and time together.", "Watch the trend. One full week says little, four in a row say a lot."],
  "168 hours minus sleep, work, the way to work and duties are your own hours. The ratio divides them by work, the way there and duties."),
 ("time-audit", "audit", "Time audit", "Free time audit tool: your guess against your real week", "Free time audit",
  "Write down what you think your week looks like, count it for seven days, and see where you were wrong.",
  ["The biggest gap comes first. It shows where your picture of the week and the week itself are furthest apart.",
   "More than you thought is not bad in itself. More sleep or more time with family can be good news."],
  ["Guess first, then count. The other way round, the guess is no longer honest.", "Note your time three times a day, in half hours: at lunch, after work and before bed.", "Change one thing, and repeat the audit after two weeks."],
  "Counted hours minus guessed hours, for each area. The area with the biggest difference is named first. The numbers you start with are an example."),
 ("time-tracker", "day", "Time tracker", "Free personal time tracker: try it on one day", "Free personal time tracker",
  "Choose an activity and paint your yesterday in half hours. This is how you log in LifeAlpha.",
  ["The bar shows how your 24 hours were split. When a day is full, LifeAlpha gives it a rating and compares it with your other days.",
   "It is made for one person and their own life, not for timesheets, clients or a boss."],
  ["Log three times a day, while you still remember what you did.", "Keep going for a week, so that working days and the weekend are both in it.", "Then look at what your best days have in common."],
  "The day you paint here stays on this page and is gone when you close it. With a free account your days are saved, and only your sign-in opens them."),
]

# The template that does the same on paper or in Excel.
TEMPLATES = {"assessment": "weekly-scorecard", "week": "168-hour-planner", "learning": "goal-tracker", "balance": "work-life-balance-planner", "audit": "time-audit"}

# The assessment keeps its short address, the calculators stand below Free tools.
where = lambda address: ("/" if address == "productivity-assessment" else "/tools/") + address
def icon_of(tool):
    if tool in ("audit", "day"): return icon(AUDIT if tool == "audit" else DAY)
    return re.search(rf'<a href="#{tool}">(<span class="ico".*?</span>)', hub, re.S).group(1)
def calculator(tool):
    if tool in ("audit", "day"): return audit if tool == "audit" else day
    section = re.search(rf'<section class="card" id="{tool}">.*?</section>', hub, re.S).group(0)
    return re.sub(r'<p class="more">.*?</p>|<figure class="saying".*?</figure>', "", section)

def page(entry):
    address, tool, _, title, heading, lead, tells, steps, how = entry
    e, url = html.escape, "https://lifealpha.app" + where(address)
    text = hub.replace("https://lifealpha.app/tools", url)
    name = re.search(r"<title>(.*?)</title>", hub).group(1); about = re.search(r'<meta name="description" content="(.*?)">', hub).group(1)
    text = text.replace(name, e(title) + " · LifeAlpha").replace(about, e(lead))
    data = json.dumps({"@context": "https://schema.org", "@type": "WebApplication", "name": heading, "url": url, "description": lead, "applicationCategory": "LifestyleApplication", "operatingSystem": "Any, in the browser", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"}}, ensure_ascii=False)
    if "/tools/" in url: text = text.replace('<meta charset="utf-8">\n', '<meta charset="utf-8">\n<base href="/">\n', 1)   # its files are at the root
    text = text.replace("</head>", f'<script type="application/ld+json">{data}</script>\n</head>').replace('href="/tools" aria-current="page"', 'href="/tools" aria-current="true"')
    last = re.search(r'  <section class="card" id="start">.*?</section>\n', hub, re.S).group(0)
    others = "".join(f'<li><a href="{where(a)}">{icon_of(t)}{n}</a></li>' for a, t, n, *_ in PAGES if t != tool) + re.search(r'<li><a href="/templates">.*?</li>', hub).group(0)
    main = (f'<main class="wrap">\n  <h1>{e(heading)}</h1>\n  <p class="lead">{e(lead)}</p>\n  {calculator(tool)}\n  <p class="share"><button type="button" class="btn" id="shareTool">{SHARE}Share this calculator</button><span id="shareSaid" role="status"></span></p>\n'
            f'  <div class="explain">\n    <section class="card"><h2>{"What your day tells you" if tool == "day" else "What the result tells you"}</h2>{"".join(f"<p>{e(t)}</p>" for t in tells)}</section>\n'
            f'    <section class="card"><h2>What to do next</h2><ol>{"".join(f"<li>{e(t)}</li>" for t in steps)}</ol>{f'<p class="more"><a href="/templates#{TEMPLATES[tool]}">Download the free template for it</a></p>' if tool in TEMPLATES else ""}</section>\n  </div>\n'
            f'  <section class="card"><h2>{"What happens with this day" if tool == "day" else "How it is calculated"}</h2><p>{e(how)}</p></section>\n'
            f'{last}  <h2>More free tools</h2>\n  <ul class="toc">{others}</ul>\n</main>')
    return re.sub(r'<main class="wrap">.*</main>', lambda _: main, text, flags=re.S)

if __name__ == "__main__":
    different = []
    for entry in PAGES:
        file, text = ROOT / (where(entry[0])[1:] + ".html"), page(entry)
        if not file.exists() or file.read_text(encoding="utf-8") != text: different.append(where(entry[0]))
        if "--check" not in sys.argv: file.write_text(text, encoding="utf-8")
    print("differs:" if "--check" in sys.argv else "written:", ", ".join(different) or "nothing")
    sys.exit(1 if different and "--check" in sys.argv else 0)
