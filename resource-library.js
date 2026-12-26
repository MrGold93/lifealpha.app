// The larger part of the Resources tab: more books, products, courses and so on, and who recommends which book.
//
// books: [title, author, why] · products: [name, why] · certs, courses, tools, news: [name, provider, why, address]
window.resourceLibrary = (() => {
  const edx = query => 'https://www.edx.org/search?q=' + encodeURIComponent(query)
  const udemy = query => 'https://www.udemy.com/courses/search/?q=' + encodeURIComponent(query)
  const skillshare = query => 'https://www.skillshare.com/en/search?query=' + encodeURIComponent(query)

  // Affiliate programmes. Every link on the Resources tab works without them.
  // After joining one, put the link it gives you in `link`: {address} stands for the page's address, {encoded} for the same, encoded.
  // Impact links look like https://imp.i123456.net/c/111/222/333?u={encoded}; a code in the address looks like {address}?ref=code.
  // Amazon works with a tracking ID instead: `amazonTag` in resources.js.
  const programmes = [
    { name: 'Coursera', hosts: ['coursera.org'], pays: '15–45%', network: 'Impact', join: 'https://coursera.org/about/affiliates', link: '' },
    { name: 'Interaction Design Foundation', hosts: ['ixdf.org'], pays: '50% of the membership', network: 'Own programme', join: 'https://ixdf.org/affiliate', link: '' },
    { name: 'DataCamp', hosts: ['datacamp.com'], pays: '15–20% of a yearly plan, 50–80% of a first month', network: 'Impact', join: 'https://datacamp.com/affiliates', link: '' },
    { name: 'Domestika', hosts: ['domestika.org'], pays: '40% of a first purchase, 20% after', network: 'Impact', join: 'https://domestika.org/en/affiliates', link: '' },
    { name: 'Todoist', hosts: ['todoist.com'], pays: 'Up to 25%', network: 'PartnerStack', join: 'https://todoist.com/help/articles/todoist-partner-programs', link: '' },
    { name: 'Skillshare', hosts: ['skillshare.com'], pays: '20%, up to $34', network: 'Impact', join: 'https://www.skillshare.com/en/affiliates', link: '' },
    { name: 'Udemy', hosts: ['udemy.com'], pays: '10%', network: 'Impact', join: 'https://partnersupport.udemy.com/hc/en-us/articles/360049412813-What-is-the-Commission', link: '' },
    { name: 'edX', hosts: ['edx.org'], pays: '10%', network: 'Impact', join: 'https://edx.org/affiliate-program', link: '' },
    { name: 'O’Reilly', hosts: ['oreilly.com'], pays: '8% of a membership', network: 'Impact', join: 'https://www.oreilly.com/affiliates/index.html', link: '' },
    { name: 'Blinkist', hosts: ['blinkist.com'], pays: 'Not stated', network: 'Impact', join: 'https://www.blinkist.com/en/affiliates.html', link: '' }
  ]

  // Who recommends which book. Every line comes from the page next to it: keep it that way when you add one.
  const known = {
    Atwood: 'Jeff Atwood, co-founder of Stack Overflow', Bezos: 'Jeff Bezos, founder of Amazon', Buffett: 'Warren Buffett, investor',
    Dalio: 'Ray Dalio, founder of Bridgewater', Ferriss: 'Tim Ferriss, author and podcaster', Gates: 'Bill Gates, co-founder of Microsoft',
    Gilbert: 'Elizabeth Gilbert, author', Gladwell: 'Malcolm Gladwell, author', Godin: 'Seth Godin, marketing author',
    Horowitz: 'Ben Horowitz, co-founder of Andreessen Horowitz', King: 'Stephen King, author', Kipchoge: 'Eliud Kipchoge, Olympic marathon champion',
    Munger: 'Charlie Munger, investor', Musk: 'Elon Musk, CEO of Tesla and SpaceX', Nadella: 'Satya Nadella, CEO of Microsoft', Obama: 'Barack Obama, former US president',
    Ogilvy: 'David Ogilvy, founder of Ogilvy & Mather', Sandberg: 'Sheryl Sandberg, former COO of Meta'
  }
  const recommendations = [
    ['Atwood', 'https://blog.codinghorror.com/recommended-reading-for-developers/', ['Code Complete', 'The Mythical Man-Month', 'The Pragmatic Programmer', 'Don’t Make Me Think', 'The Design of Everyday Things']],
    ['Bezos', 'https://fs.blog/jeff-bezoss-reading-list/', ['Sam Walton: Made in America', 'The Innovator’s Dilemma', 'Good to Great', 'The Goal', 'The Mythical Man-Month']],
    ['Buffett', 'https://www.weforum.org/stories/leadership/18-books-warren-buffett-thinks-everyone-should-read', ['The Intelligent Investor', 'Security Analysis']],
    ['Dalio', 'https://www.cnbc.com/2018/01/24/4-books-that-billionaire-ray-dalio-thinks-everyone-should-read.html', ['The Lessons of History']],
    ['Ferriss', 'https://mostrecommendedbooks.com/people/tim-ferriss-recommended-books', ['Bird by Bird', 'Four Thousand Weeks']],
    ['Gates', 'https://bookriot.com/bill-gates-book-recommendations/amp/', ['Shoe Dog', 'Mindset', 'Why We Sleep', 'Thinking, Fast and Slow']],
    ['Gates', 'https://www.shortform.com/best-books/person/bill-gates-recommended-books-reading-list-28906', ['Principles', 'When Breath Becomes Air']],
    ['Gilbert', 'https://www.goodreads.com/interviews/show/1059.Elizabeth_Gilbert', ['The Artist’s Way']],
    ['Gladwell', 'https://atulgawande.com/?p=54', ['The Checklist Manifesto']],
    ['Godin', 'https://www.shortform.com/best-books/person/seth-godin-recommended-books-reading-list-336', ['Crossing the Chasm', 'Positioning', 'Scientific Advertising', 'The War of Art']],
    ['Horowitz', 'https://www.shortform.com/best-books/person/ben-horowitz-recommended-books-reading-list-455', ['The Innovator’s Dilemma', 'High Output Management', 'The Lean Startup', 'Zero to One']],
    ['King', 'https://medium.com/new-writers-welcome/stephen-king-recommends-only-one-book-on-writing-7f2c86f82f8d', ['The Elements of Style']],
    ['Kipchoge', 'https://worldathletics.org/personal-best/culture/eliud-kipchoge-lockdown-reading-list', ['Who Moved My Cheese?', 'Talking to Strangers', 'The Infinite Game']],
    ['Munger', 'https://www.inc.com/jessica-stillman/10-book-recommendations-from-warren-buffett-s-right-hand-man.html', ['Influence', 'Getting to Yes']],
    ['Musk', 'https://interestingengineering.com/lists/11-book-recommendations-from-elon-musks-reading-list', ['Zero to One']],
    ['Nadella', 'https://www.weforum.org/stories/2020/01/all-the-books-microsoft-ceo-satya-nadella-talked-about-at-davos/', ['Mindset']],
    ['Obama', 'https://shortform.com/best-books/person/barack-obama-recommended-books-reading-list-7425', ['Thinking, Fast and Slow', 'Being Mortal']],
    ['Ogilvy', 'https://en.wikipedia.org/wiki/Scientific_Advertising', ['Scientific Advertising']],
    ['Sandberg', 'https://www.themuse.com/advice/7-books-sheryl-sandberg-thinks-you-should-readbut-only-if-you-want-to-be-awesome-at-work', ['The Lean Startup']]
  ]
  // The people who recommend a book: [{ who, source }]
  const recommendedBy = title => recommendations.filter(([, , titles]) => titles.includes(title)).map(([id, source]) => ({ who: known[id], source }))

  const economist = ['The Economist', '', 'Weekly world news, business and politics.', 'https://www.economist.com/']
  const ft = ['Financial Times', '', 'Daily business and market news.', 'https://www.ft.com/']
  const hbr = ['Harvard Business Review', '', 'Management research in practical articles.', 'https://hbr.org/']
  const wsj = ['The Wall Street Journal', '', 'Daily news on companies and markets.', 'https://www.wsj.com/']
  const goodToGreat = ['Good to Great', 'Jim Collins', 'What companies did that made a lasting jump.']
  const mindset = ['Mindset', 'Carol Dweck', 'Why seeing ability as something you grow changes how you learn.']
  const elements = ['The Elements of Style', 'William Strunk Jr. and E. B. White', 'Short rules for clear sentences.']

  const fields = {
    general: {
      books: [mindset, ['Essentialism', 'Greg McKeown', 'Do fewer things, and do them well.'],
        ['The 7 Habits of Highly Effective People', 'Stephen Covey', 'A classic on priorities and working with others.'],
        ['Thinking, Fast and Slow', 'Daniel Kahneman', 'How judgement goes wrong, and when to slow down.'],
        ['The Lessons of History', 'Will and Ariel Durant', 'Patterns from thousands of years in about 100 pages.'],
        ['Peak', 'Anders Ericsson and Robert Pool', 'How experts practise.']],
      certs: [['Project Management Professional (PMP)', 'Project Management Institute', 'Useful in almost any industry, once you have led projects.', 'https://www.pmi.org/certifications/project-management-pmp'],
        ['Digital Marketing Certification', 'HubSpot Academy', 'An online course that ends with a certificate.', 'https://academy.hubspot.com/courses/digital-marketing']],
      courses: [['Harvard online courses', 'Harvard University', 'Many subjects, some of them free.', 'https://pll.harvard.edu/Catalog/Free'],
        ['Personal development courses', 'Udemy', 'Short courses on one skill at a time.', udemy('personal development')],
        ['Career courses', 'edX', 'University courses on many subjects.', edx('career development')]],
      tools: [['Notion', '', 'Notes, plans and lists in one place.', 'https://www.notion.com/'], ['Anki', '', 'Flashcards that come back just before you forget them.', 'https://apps.ankiweb.net/']],
      products: [['E-reader', 'Carry every book, and read without notifications.'], ['Noise-cancelling headphones', 'Quiet for deep work and travel.']],
      news: [economist, hbr, ['TED Talks', '', 'Short talks by people at the top of their field.', 'https://www.ted.com/talks'], ['Aeon', '', 'Long essays on ideas and culture.', 'https://aeon.co/']]
    },
    software: {
      books: [['Operating Systems: Design and Implementation', 'Andrew Tanenbaum and Albert Woodhull', 'The textbook that led Linus Torvalds to write Linux.'],
        ['Code Complete', 'Steve McConnell', 'A thorough guide to building software well.'],
        ['The Mythical Man-Month', 'Frederick Brooks', 'Why adding people to a late project makes it later.'],
        ['Structure and Interpretation of Computer Programs', 'Harold Abelson and Gerald Jay Sussman', 'Learn to think in programs.'],
        ['Introduction to Algorithms', 'Thomas Cormen and others', 'The standard reference on algorithms.'],
        ['Site Reliability Engineering', 'Betsy Beyer and others', 'How Google keeps its systems running.']],
      certs: [['AWS Certified Solutions Architect – Associate', 'Amazon Web Services', 'Design systems in the cloud.', 'https://aws.amazon.com/certification/certified-solutions-architect-associate/'],
        ['Certified Kubernetes Administrator', 'Linux Foundation', 'A practical exam on running containers.', 'https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/'],
        ['Professional Scrum Master', 'Scrum.org', 'Shows you know how Scrum teams work.', 'https://www.scrum.org/professional-scrum-certifications']],
      courses: [['The Missing Semester', 'MIT', 'The shell, Git and other tools that lectures skip.', 'https://missing.csail.mit.edu/'],
        ['O’Reilly online learning', 'O’Reilly', 'Books, live events and courses in one membership.', 'https://www.oreilly.com/online-learning/'],
        ['Web development courses', 'Udemy', 'Project-based courses in one language or framework.', udemy('web development')],
        ['FOSDEM', 'Brussels, every year', 'A free conference for open-source developers.', 'https://fosdem.org/']],
      tools: [['GitHub', '', 'Show your work and join open-source projects.', 'https://github.com/'], ['Visual Studio Code', '', 'A free editor for almost every language.', 'https://code.visualstudio.com/'], ['LeetCode', '', 'Practise coding interviews.', 'https://leetcode.com/']],
      products: [['Ergonomic office chair', 'Sit well through long sessions.'], ['Noise-cancelling headphones', 'Protect a deep-work block in a busy office.']],
      news: [['Hacker News', '', 'What developers are reading today.', 'https://news.ycombinator.com/'], ['Ars Technica', '', 'Technology news with technical depth.', 'https://arstechnica.com/'], ['InfoQ', '', 'Software architecture and engineering practice.', 'https://www.infoq.com/'], ['The Pragmatic Engineer', '', 'A newsletter on engineering at large companies.', 'https://newsletter.pragmaticengineer.com/']]
    },
    data: {
      books: [['The Worlds I See', 'Fei-Fei Li', 'Her own story, from immigrant to leading researcher.'],
        ['An Introduction to Statistical Learning', 'Gareth James and others', 'The main methods, explained with examples.'],
        ['Deep Learning', 'Ian Goodfellow, Yoshua Bengio and Aaron Courville', 'The theory of neural networks.'],
        ['Designing Machine Learning Systems', 'Chip Huyen', 'Take a model from notebook to real use.'],
        ['Pattern Recognition and Machine Learning', 'Christopher Bishop', 'The mathematics in depth.'],
        ['The Signal and the Noise', 'Nate Silver', 'Why predictions fail, and how to make better ones.']],
      certs: [['Power BI Data Analyst Associate', 'Microsoft', 'Turn data into reports people use.', 'https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/'],
        ['Professional Machine Learning Engineer', 'Google Cloud', 'Build and run models in production.', 'https://cloud.google.com/learn/certification/machine-learning-engineer']],
      courses: [['Deep Learning Specialization', 'DeepLearning.AI on Coursera', 'Andrew Ng’s own course on neural networks.', 'https://www.coursera.org/specializations/deep-learning'],
        ['Practical Deep Learning for Coders', 'fast.ai', 'A free course that starts with working models.', 'https://course.fast.ai/'],
        ['Data courses', 'DataCamp', 'Short exercises in Python, R and SQL.', 'https://www.datacamp.com/courses-all'],
        ['NeurIPS', 'Every year', 'A leading research conference, with papers online.', 'https://neurips.cc/']],
      tools: [['Kaggle', '', 'Real data sets, competitions and notebooks.', 'https://www.kaggle.com/'], ['arXiv', '', 'New research papers, free to read.', 'https://arxiv.org/'], ['Google Colab', '', 'Run Python notebooks in the browser.', 'https://colab.research.google.com/']],
      products: [['Large whiteboard', 'Work out a model before you code it.'], ['External SSD', 'Keep large data sets off your laptop.']],
      news: [['The Batch', 'DeepLearning.AI', 'Andrew Ng’s weekly newsletter on AI.', 'https://www.deeplearning.ai/the-batch/'], ['MIT Technology Review', '', 'What new technology means.', 'https://www.technologyreview.com/'], ['Nature', '', 'New research from every science.', 'https://www.nature.com/'], ['FlowingData', '', 'Charts and how they are made.', 'https://flowingdata.com/']]
    },
    design: {
      books: [['Make It Bigger', 'Paula Scher', 'Her work, and how she got clients to say yes.'],
        ['As Little Design as Possible', 'Sophie Lovell', 'The work of Dieter Rams.'],
        ['The Elements of Typographic Style', 'Robert Bringhurst', 'The reference on type.'],
        ['Interaction of Color', 'Josef Albers', 'Learn to see how colours change each other.'],
        ['Grid Systems in Graphic Design', 'Josef Müller-Brockmann', 'Order a page with a grid.'],
        ['Sprint', 'Jake Knapp', 'Test a design with real people in five days.']],
      certs: [['UX Certification', 'Nielsen Norman Group', 'Earned with live courses and exams.', 'https://www.nngroup.com/ux-certification/'],
        ['Adobe Certified Professional', 'Adobe', 'Exams for Photoshop, Illustrator and InDesign.', 'https://certifiedprofessional.adobe.com/en/exams']],
      courses: [['UX design courses', 'Interaction Design Foundation', 'One membership for all courses.', 'https://ixdf.org/courses'],
        ['Live UX training', 'Nielsen Norman Group', 'Seminars with researchers, every month.', 'https://www.nngroup.com/training'],
        ['Design courses', 'Domestika', 'Projects taught by working designers.', 'https://www.domestika.org/en/courses'],
        ['Graphic design classes', 'Skillshare', 'Short classes with a project.', skillshare('graphic design')]],
      tools: [['Figma', '', 'Design and prototype together, in the browser.', 'https://www.figma.com/'], ['Google Fonts', '', 'Free typefaces for any project.', 'https://fonts.google.com/'], ['Behance', '', 'Show a portfolio and study others.', 'https://www.behance.net/']],
      products: [['Colour swatch guide', 'Match colours in print.'], ['Fineliner pen set', 'Clean lines for quick sketches.']],
      news: [['Dezeen', '', 'Architecture and design news.', 'https://www.dezeen.com/'], ['It’s Nice That', '', 'New creative work every day.', 'https://www.itsnicethat.com/'], ['Eye Magazine', '', 'An international review of graphic design.', 'https://www.eyemagazine.com/'], ['Smashing Magazine', '', 'Practical articles on web design.', 'https://www.smashingmagazine.com/']]
    },
    fitness: {
      books: [['Who Moved My Cheese?', 'Spencer Johnson', 'A short story about dealing with change.'],
        ['The Infinite Game', 'Simon Sinek', 'Play for the long term.'],
        ['Talking to Strangers', 'Malcolm Gladwell', 'Why we misread people.'],
        ['Peak', 'Anders Ericsson and Robert Pool', 'How experts practise.'],
        ['The Sports Gene', 'David Epstein', 'What is talent and what is training.'],
        ['Starting Strength', 'Mark Rippetoe', 'The basic barbell lifts, step by step.']],
      certs: [['Certified Strength and Conditioning Specialist', 'NSCA', 'For people who train athletes.', 'https://www.nsca.com/certification/cscs/'],
        ['NSCA Certified Personal Trainer', 'NSCA', 'For people who train clients one to one.', 'https://www.nsca.com/certification/nsca-cpt/nsca-cpt-exam-prerequisites/']],
      courses: [['Personal trainer courses', 'Udemy', 'Programming, anatomy and coaching.', udemy('personal trainer')],
        ['Nutrition courses', 'edX', 'University courses on food and health.', edx('nutrition')],
        ['NSCA events', 'NSCA', 'Conferences and clinics for coaches.', 'https://www.nsca.com/events/']],
      tools: [['Strava', '', 'Record runs and rides, and train with friends.', 'https://www.strava.com/'], ['TrainingPeaks', '', 'Plan a season and follow training load.', 'https://www.trainingpeaks.com/']],
      products: [['Heart rate monitor chest strap', 'Train at the right effort.'], ['Compression boots', 'Part of LeBron James’s recovery.'], ['Sleep mask', 'Make a nap or an early night easier.']],
      news: [['Runner’s World', '', 'Training plans and running news.', 'https://www.runnersworld.com/'], ['Outside', '', 'Endurance, outdoor sport and health.', 'https://www.outsideonline.com/'], ['The Athletic', '', 'In-depth sports reporting.', 'https://www.nytimes.com/athletic/'], ['Stronger by Science', '', 'Strength research explained.', 'https://www.strongerbyscience.com/']]
    },
    health: {
      books: [['Complications', 'Atul Gawande', 'A surgeon on learning, doubt and mistakes.'],
        ['Notes on Nursing', 'Florence Nightingale', 'The 1859 book on what good care needs.'],
        ['The Emperor of All Maladies', 'Siddhartha Mukherjee', 'A history of cancer and the people who fought it.'],
        ['The Man Who Mistook His Wife for a Hat', 'Oliver Sacks', 'Patients’ stories from a neurologist.'],
        ['This Is Going to Hurt', 'Adam Kay', 'The honest diary of a junior doctor.'],
        ['Oxford Handbook of Clinical Medicine', 'Ian Wilkinson and others', 'The pocket reference for the ward.']],
      certs: [['Basic Life Support', 'American Heart Association', 'Asked for in many clinical jobs.', 'https://cpr.heart.org/en/courses/basic-life-support-course-options'],
        ['Certified Professional in Healthcare Quality', 'NAHQ', 'For people who improve how care works.', 'https://www.nahq.org/credentials/cphq-certified-professional-in-healthcare-quality/']],
      courses: [['Healthcare professional courses', 'American Heart Association', 'Resuscitation training at every level.', 'https://cpr.heart.org/en/cpr-courses-and-kits/healthcare-professional'],
        ['Medicine courses', 'edX', 'University courses for clinicians and students.', edx('medicine')],
        ['AI for Medicine', 'DeepLearning.AI on Coursera', 'What machine learning can do in diagnosis.', 'https://www.coursera.org/specializations/ai-for-medicine']],
      tools: [['PubMed', '', 'Search medical research for free.', 'https://pubmed.ncbi.nlm.nih.gov/'], ['Anki', '', 'Flashcards that come back just before you forget them.', 'https://apps.ankiweb.net/'], ['MDCalc', '', 'Clinical scores and calculators.', 'https://www.mdcalc.com/']],
      products: [['Stethoscope', 'A good one lasts for years.'], ['Insulated water bottle', 'Drink enough on a long shift.']],
      news: [['The Lancet', '', 'Research and comment on global health.', 'https://www.thelancet.com/'], ['The New England Journal of Medicine', '', 'New trials and case reviews.', 'https://www.nejm.org/'], ['STAT', '', 'News on medicine and biotech.', 'https://www.statnews.com/'], ['The BMJ', '', 'Clinical research and practice.', 'https://www.bmj.com/']]
    },
    marketing: {
      books: [['Scientific Advertising', 'Claude Hopkins', 'Test, measure and give people a reason to buy.'],
        ['Ogilvy on Advertising', 'David Ogilvy', 'His own rules, with examples.'],
        ['Positioning', 'Al Ries and Jack Trout', 'Own one idea in the customer’s mind.'],
        ['Crossing the Chasm', 'Geoffrey Moore', 'Move a new product from fans to the mainstream.'],
        ['This Is Marketing', 'Seth Godin', 'Find the smallest group you can serve well.'],
        ['Contagious', 'Jonah Berger', 'Why people share some things and not others.']],
      certs: [['Inbound Marketing Certification', 'HubSpot Academy', 'Bring customers in with useful content.', 'https://academy.hubspot.com/courses/inbound-marketing'],
        ['Google Ads certifications', 'Google Skillshop', 'Search, display and video advertising.', 'https://skillshop.withgoogle.com/'],
        ['CIM qualifications', 'Chartered Institute of Marketing', 'From foundation level to diploma.', 'https://www.cim.co.uk/qualifications/']],
      courses: [['Digital Marketing Certification Course', 'HubSpot Academy', 'The basics in one online course.', 'https://academy.hubspot.com/courses/digital-marketing'],
        ['Copywriting courses', 'Udemy', 'Write pages and emails that sell.', udemy('copywriting')],
        ['Social media classes', 'Skillshare', 'Content, video and planning.', skillshare('social media marketing')],
        ['Cannes Lions', 'Every June', 'The festival of the best advertising in the world.', 'https://www.canneslions.com/']],
      tools: [['Google Trends', '', 'See what people search for, and when.', 'https://trends.google.com/'], ['Canva', '', 'Make graphics without a designer.', 'https://www.canva.com/'], ['HubSpot', '', 'Keep contacts, email and sales in one place.', 'https://www.hubspot.com/']],
      products: [['Phone tripod', 'Steady video with the phone you have.'], ['Swipe file binder', 'Keep ads that worked on you.']],
      news: [['Adweek', '', 'News on brands and agencies.', 'https://www.adweek.com/'], ['Marketing Week', '', 'Strategy and careers in marketing.', 'https://www.marketingweek.com/'], ['Seth’s Blog', 'Seth Godin', 'One short idea every day.', 'https://seths.blog/'], hbr]
    },
    finance: {
      books: [['Security Analysis', 'Benjamin Graham and David Dodd', 'The deeper book by Buffett’s teacher.'],
        ['The Essays of Warren Buffett', 'Warren Buffett and Lawrence Cunningham', 'His letters, sorted by subject.'],
        ['Principles', 'Ray Dalio', 'The rules he wrote down for work and life.'],
        ['The Lessons of History', 'Will and Ariel Durant', 'Patterns from thousands of years in about 100 pages.'],
        ['A Random Walk Down Wall Street', 'Burton Malkiel', 'The case for simple, low-cost investing.'],
        ['Barbarians at the Gate', 'Bryan Burrough and John Helyar', 'The story of one famous takeover.']],
      certs: [['CFA Program', 'CFA Institute', 'Three levels, for investment careers.', 'https://www.cfainstitute.org/programs'],
        ['ACCA Qualification', 'ACCA', 'An accounting qualification known worldwide.', 'https://www.accaglobal.com/gb/en/qualifications/glance/acca/how.html']],
      courses: [['Finance courses', 'edX', 'University courses from corporate finance to investing.', edx('finance')],
        ['Financial modelling courses', 'Udemy', 'Build models in Excel.', udemy('financial modeling')],
        ['Berkshire Hathaway annual meeting', 'Omaha, every spring', 'Hours of questions and answers on investing.', 'https://www.berkshirehathaway.com/']],
      tools: [['Damodaran Online', 'NYU Stern', 'Free data and lectures on valuation.', 'https://pages.stern.nyu.edu/~adamodar/'], ['SEC EDGAR', '', 'Read the reports of US companies.', 'https://www.sec.gov/edgar/search/'], ['FRED', '', 'Economic data and charts.', 'https://fred.stlouisfed.org/']],
      products: [['Second monitor', 'Keep the model and the report side by side.'], ['Desk calculator', 'Check a number without leaving the page.']],
      news: [economist, ft, wsj, ['Berkshire Hathaway letters', 'Warren Buffett', 'Every shareholder letter since 1977, free.', 'https://www.berkshirehathaway.com/letters/letters.html']]
    },
    law: {
      books: [['Just Mercy', 'Bryan Stevenson', 'His cases, and why he kept going.'],
        ['My Own Words', 'Ruth Bader Ginsburg', 'Her speeches and writing.'],
        ['The Rule of Law', 'Tom Bingham', 'What the phrase means, by a senior judge.'],
        ['Never Split the Difference', 'Chris Voss', 'Negotiation from a former FBI negotiator.'], elements],
      certs: [['CIPP/E', 'IAPP', 'Shows you know European data protection.', 'https://iapp.org/certify/cipp']],
      courses: [['Contract Law: From Trust to Promise to Contract', 'Harvard University', 'How contracts work, through real cases.', 'https://pll.harvard.edu/course/contractsx-trust-promise-contract'],
        ['Law courses', 'Harvard University', 'Online and in person.', 'https://pll.harvard.edu/subject/law-0'],
        ['European data protection training', 'IAPP', 'Prepares for the CIPP/E exam.', 'https://iapp.org/train/cippe-training']],
      tools: [['EUR-Lex', '', 'European Union law, free.', 'https://eur-lex.europa.eu/'], ['Oyez', '', 'US Supreme Court cases with audio.', 'https://www.oyez.org/'], ['Zotero', '', 'Collect sources and cite them.', 'https://www.zotero.org/']],
      products: [['Document bag', 'Carry files without creasing them.'], ['Fountain pen', 'For notes and signatures.']],
      news: [['SCOTUSblog', '', 'Every US Supreme Court case explained.', 'https://www.scotusblog.com/'], ['Verfassungsblog', '', 'Debate on constitutional law in Europe.', 'https://verfassungsblog.de/'], ['Law.com', '', 'News on firms and courts.', 'https://www.law.com/'], economist]
    },
    founder: {
      books: [['Sam Walton: Made in America', 'Sam Walton with John Huey', 'The founder of Walmart in his own words.'],
        ['The Innovator’s Dilemma', 'Clayton Christensen', 'Why good companies miss change.'],
        goodToGreat, ['The Goal', 'Eliyahu Goldratt and Jeff Cox', 'Find the one bottleneck, told as a story.'],
        ['The Everything Store', 'Brad Stone', 'How Amazon was built.'], ['Shoe Dog', 'Phil Knight', 'The founder of Nike on the hard early years.']],
      certs: [],
      courses: [['Entrepreneurship Essentials', 'Harvard Business School Online', 'Find, test and finance an idea.', 'https://online.hbs.edu/courses/entrepreneurship-essentials'],
        ['Stanford eCorner', 'Stanford University', 'Free talks by founders.', 'https://ecorner.stanford.edu/'],
        ['Startup courses', 'Udemy', 'Practical skills, one at a time.', udemy('startup')]],
      tools: [['Stripe', '', 'Take payments online.', 'https://stripe.com/'], ['Trello', '', 'See all work on one board.', 'https://trello.com/'], ['Product Hunt', '', 'Launch a product and see new ones.', 'https://www.producthunt.com/']],
      products: [['Portable phone charger', 'For days between meetings.'], ['Label printer', 'Useful from the first orders.']],
      news: [economist, ['TechCrunch', '', 'Startup and funding news.', 'https://techcrunch.com/'], ['Y Combinator blog', '', 'Advice from people who fund startups.', 'https://www.ycombinator.com/blog'], ['Inc.', '', 'For owners of growing companies.', 'https://www.inc.com/']]
    },
    teaching: {
      books: [['In the Middle', 'Nancie Atwell', 'How she runs a class of readers and writers.'],
        ['The Reading Zone', 'Nancie Atwell', 'Help students become readers for life.'],
        ['The One World Schoolhouse', 'Salman Khan', 'His case for learning at your own pace.'],
        ['How Learning Works', 'Susan Ambrose and others', 'Research turned into teaching principles.'],
        ['Small Teaching', 'James Lang', 'Small changes you can make tomorrow.'], mindset],
      certs: [['National Board Certification', 'NBPTS', 'For experienced teachers in the United States.', 'https://www.nbpts.org/certification/overview/'],
        ['CELTA', 'Cambridge English', 'Teach English anywhere in the world.', 'https://www.cambridgeenglish.org/teaching-english/teaching-qualifications/celta/']],
      courses: [['Education courses', 'edX', 'University courses on learning and schools.', edx('education teacher')],
        ['Teaching online courses', 'Udemy', 'Plan and record your own lessons.', udemy('online teaching')],
        ['researchED', 'Conferences in many countries', 'Teachers and researchers share what works.', 'https://researched.org.uk/']],
      tools: [['Khan Academy', '', 'Free lessons and practice for a class.', 'https://www.khanacademy.org/'], ['Kahoot!', '', 'Turn a review into a game.', 'https://kahoot.com/'], ['Google Classroom', '', 'Hand out and collect work.', 'https://classroom.google.com/']],
      products: [['Mini whiteboards set', 'See every student’s answer at once.'], ['Classroom timer', 'Keep activities to time.']],
      news: [['Edutopia', '', 'Classroom ideas that work.', 'https://www.edutopia.org/'], ['Tes', '', 'News and resources for teachers.', 'https://www.tes.com/'], ['Education Week', '', 'News on schools and policy.', 'https://www.edweek.org/'], ['The Marginalian', '', 'Essays on literature, science and life.', 'https://www.themarginalian.org/']]
    },
    creative: {
      books: [['The Source of Self-Regard', 'Toni Morrison', 'Her essays and speeches.'],
        ['The Creative Act', 'Rick Rubin', 'A producer on paying attention.'],
        ['The Artist’s Way', 'Julia Cameron', 'Twelve weeks to get creative again.'],
        ['Story', 'Robert McKee', 'How stories for the screen are built.'],
        ['Big Magic', 'Elizabeth Gilbert', 'Make things in spite of fear.'], elements],
      certs: [['Adobe Certified Professional', 'Adobe', 'Exams for Photoshop, Premiere Pro and more.', 'https://certifiedprofessional.adobe.com/en/exams']],
      courses: [['Malcolm Gladwell teaches writing', 'MasterClass', 'Research and write stories people finish.', 'https://www.masterclass.com/classes/malcolm-gladwell-teaches-writing'],
        ['Creative courses', 'Domestika', 'Illustration, film, craft and writing.', 'https://www.domestika.org/en/courses'],
        ['Creative writing classes', 'Skillshare', 'Short classes with a project.', skillshare('creative writing')]],
      tools: [['Scrivener', '', 'Organise a long text and its research.', 'https://www.literatureandlatte.com/scrivener/overview'], ['DaVinci Resolve', '', 'Edit and colour video, with a free version.', 'https://www.blackmagicdesign.com/products/davinciresolve'], ['Project Gutenberg', '', 'Thousands of classic books, free.', 'https://www.gutenberg.org/']],
      products: [['Word count desk calendar', 'Mark every day you reach your target.'], ['Softbox light', 'Even light for photos and video.']],
      news: [['The New Yorker', '', 'Reporting, fiction and criticism.', 'https://www.newyorker.com/'], ['The Paris Review', '', 'Long interviews with writers.', 'https://www.theparisreview.org/'], ['Poets & Writers', '', 'Contests, grants and publishers.', 'https://www.pw.org/'], ['Creative Review', '', 'Commercial creative work.', 'https://www.creativereview.co.uk/']]
    },
    leader: {
      books: [['Hit Refresh', 'Satya Nadella', 'How he changed the culture at Microsoft.'],
        ['My Life in Full', 'Indra Nooyi', 'Work, family and leading PepsiCo.'], goodToGreat,
        ['Multipliers', 'Liz Wiseman', 'Leaders who bring out more in others.'],
        ['The First 90 Days', 'Michael Watkins', 'A plan for a new role.'],
        ['Turn the Ship Around!', 'David Marquet', 'A submarine captain who stopped giving orders.'],
        ['Leaders Eat Last', 'Simon Sinek', 'Why teams need to feel safe.']],
      certs: [['Project Management Professional (PMP)', 'Project Management Institute', 'The best-known project certificate.', 'https://www.pmi.org/certifications/project-management-pmp'],
        ['Professional Scrum Master', 'Scrum.org', 'Lead a team that works in short cycles.', 'https://www.scrum.org/professional-scrum-certifications']],
      courses: [['Leadership Principles', 'Harvard Business School Online', 'Find your style and get feedback.', 'https://online.hbs.edu/courses/leadership-principles'],
        ['Management Essentials', 'Harvard Business School Online', 'Decisions, change and running a team.', 'https://online.hbs.edu/courses/management-essentials'],
        ['Dale Carnegie courses', 'Dale Carnegie', 'Live training in speaking and leading.', 'https://www.dalecarnegie.com/'],
        ['Leadership courses', 'edX', 'University courses for managers.', edx('leadership')]],
      tools: [['Asana', '', 'See who does what, and by when.', 'https://asana.com/'], ['Miro', '', 'A shared whiteboard for workshops.', 'https://miro.com/']],
      products: [['Conference speakerphone', 'Clear sound in mixed meetings.'], ['Thank-you cards', 'Write one by hand each week.']],
      news: [hbr, economist, ['MIT Sloan Management Review', '', 'Management research and technology.', 'https://sloanreview.mit.edu/'], ['McKinsey Insights', '', 'Free reports on industries and leading.', 'https://www.mckinsey.com/featured-insights']]
    }
  }

  // Added to every field: time is what this site is about.
  const time = {
    books: [['Getting Things Done', 'David Allen', 'Get tasks out of your head and into a system.'],
      ['Four Thousand Weeks', 'Oliver Burkeman', 'Choose well, because time is limited.'],
      ['Make Time', 'Jake Knapp and John Zeratsky', 'Pick one highlight for every day.'],
      ['Indistractable', 'Nir Eyal', 'Deal with distractions before they start.']],
    tools: [['Todoist', '', 'Lists and reminders on every device.', 'https://todoist.com/'],
      ['Forest', '', 'A tree grows while you leave your phone alone.', 'https://www.forestapp.cc/'],
      ['Blinkist', '', 'Main ideas of a book in about 15 minutes.', 'https://www.blinkist.com/']],
    products: [['Pomodoro timer cube', 'Turn it over to start 25 minutes.'], ['Weekly desk planner', 'See the whole week on one page.'], ['Phone lock box', 'Keep the phone away during a focus block.'], ['Sunrise alarm clock', 'Wake up with light for an early start.']]
  }
  const coursera = query => 'https://www.coursera.org/courses?query=' + encodeURIComponent(query)
  // Front covers come from Open Library (openlibrary.org/dev/docs/api/covers): book title -> cover number.
  // A book without one, or whose picture does not load, shows a plain cover with its title and author.
  const covers = {
    'Atomic Habits': 12539702,
    'Deep Work': 7988607,
    'So Good They Can’t Ignore You': 9215292,
    'Range': 10101241,
    'The Pragmatic Programmer': 10143650,
    'A Philosophy of Software Design': 10352230,
    'Designing Data-Intensive Applications': 8434671,
    'Refactoring': 8507565,
    'Python for Data Analysis': 7548132,
    'Storytelling with Data': 7932707,
    'Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow': 9388208,
    'Naked Statistics': 8425495,
    'The Design of Everyday Things': 15385850,
    'Don’t Make Me Think': 10329409,
    'Universal Principles of Design': 868272,
    'Thinking with Type': 812786,
    'Peak Performance': 10405023,
    'Endure': 8814451,
    'The Champion’s Mind': 14370897,
    'Science and Practice of Strength Training': 13174218,
    'The Checklist Manifesto': 8231866,
    'How Doctors Think': 395015,
    'Being Mortal': 8477368,
    'When Breath Becomes Air': 11463139,
    'Influence': 431011,
    'Made to Stick': 7004880,
    'Building a StoryBrand': 8458703,
    'SPIN Selling': 55114,
    'The Psychology of Money': 10389354,
    'Financial Intelligence': 864069,
    'The Intelligent Investor': 36434,
    'Investment Banking': 9233432,
    'Getting to Yes': 96165,
    'Thinking Like a Lawyer': 8481320,
    'Legal Writing in Plain English': 13192604,
    'Making Your Case': 12489943,
    'The Mom Test': 10660557,
    'The Lean Startup': 7104760,
    'Zero to One': 9002334,
    'The Hard Thing About Hard Things': 7279515,
    'Why Don’t Students Like School?': 6431913,
    'Make It Stick': 8188891,
    'Teach Like a Champion': 12414964,
    'The Courage to Teach': 548318,
    'The War of Art': 288439,
    'Bird by Bird': 240973,
    'Steal Like an Artist': 7244512,
    'On Writing': 9255939,
    'The Making of a Manager': 8805106,
    'High Output Management': 11427954,
    'Radical Candor': 8088432,
    'The Five Dysfunctions of a Team': 6872805,
    'The Miracle Morning': 8539416,
    'Meditations': 211529,
    'Spark': 2379210,
    'How to Read a Book': 405381,
    'The Seven Principles for Making Marriage Work': 390037,
    'The Nature Fix': 8826393,
    'Digital Minimalism': 8507540,
    'Why We Sleep': 8814155,
    'Getting Things Done': 109288,
    'Four Thousand Weeks': 11990973,
    'Make Time': 14179816,
    'Indistractable': 9129784,
    'Essentialism': 7285986,
    'Mindset': 746414,
    'The 7 Habits of Highly Effective People': 10079937,
    'Thinking, Fast and Slow': 13290711,
    'Operating Systems: Design and Implementation': 7332789,
    'Code Complete': 461500,
    'The Mythical Man-Month': 6915361,
    'Structure and Interpretation of Computer Programs': 149338,
    'Introduction to Algorithms': 2341462,
    'Site Reliability Engineering': 9196682,
    'Deep Learning': 8086288,
    'An Introduction to Statistical Learning': 12194788,
    'Pattern Recognition and Machine Learning': 9413468,
    'Designing Machine Learning Systems': 13314480,
    'The Worlds I See': 14609022,
    'The Signal and the Noise': 7256893,
    'Make It Bigger': 812717,
    'The Elements of Typographic Style': 678861,
    'Interaction of Color': 13011097,
    'Grid Systems in Graphic Design': 5402100,
    'As Little Design as Possible': 7507399,
    'Sprint': 7431269,
    'Talking to Strangers': 8779682,
    'The Infinite Game': 10189716,
    'Who Moved My Cheese?': 258839,
    'Peak': 10467082,
    'The Sports Gene': 10675291,
    'Starting Strength': 8722490,
    'Notes on Nursing': 2131934,
    'Complications': 6885902,
    'The Emperor of All Maladies': 11320203,
    'This Is Going to Hurt': 9355118,
    'Oxford Handbook of Clinical Medicine': 2333694,
    'The Man Who Mistook His Wife for a Hat': 6986188,
    'Scientific Advertising': 15057974,
    'Ogilvy on Advertising': 254264,
    'Positioning': 55745,
    'Crossing the Chasm': 684159,
    'This Is Marketing': 10846174,
    'Contagious': 9039370,
    'Principles': 8315355,
    'The Lessons of History': 7240225,
    'Security Analysis': 60206,
    'The Essays of Warren Buffett': 6497216,
    'A Random Walk Down Wall Street': 246978,
    'Barbarians at the Gate': 4095854,
    'Just Mercy': 12001726,
    'My Own Words': 13196208,
    'The Rule of Law': 15772397,
    'Never Split the Difference': 8365942,
    'The Elements of Style': 10515358,
    'The Everything Store': 7264584,
    'Sam Walton: Made in America': 371974,
    'The Innovator’s Dilemma': 9274687,
    'Good to Great': 7431270,
    'The Goal': 7262320,
    'Shoe Dog': 13169683,
    'In the Middle': 657850,
    'The One World Schoolhouse': 10239493,
    'How Learning Works': 12860880,
    'Small Teaching': 12416263,
    'The Reading Zone': 279640,
    'Story': 38437,
    'The Creative Act': 13316390,
    'The Artist’s Way': 10840008,
    'The Source of Self-Regard': 8798314,
    'Big Magic': 7434843,
    'Hit Refresh': 10209037,
    'My Life in Full': 11209763,
    'Multipliers': 9265081,
    'The First 90 Days': 863960,
    'Leaders Eat Last': 8246311,
    'Turn the Ship Around!': 8142531
  }

  // One pick for each kind of goal, by the code of its activity: a book, a podcast, a film and a course.
  const goalBooks = {
    wake: ['The Miracle Morning', 'Hal Elrod', 'Give the early hour a purpose.'],
    '1.01': ['Meditations', 'Marcus Aurelius', 'Short notes on staying calm and fair.'],
    '1.02': ['Make It Stick', 'Peter Brown, Henry Roediger and Mark McDaniel', 'Remember more of what you study.'],
    '1.03': ['Deep Work', 'Cal Newport', 'Get more from the hours you work.'],
    '1.04': ['Spark', 'John Ratey', 'What exercise does for the brain.'],
    '1.05': ['How to Read a Book', 'Mortimer Adler and Charles Van Doren', 'Read with a purpose and keep more of it.'],
    '1.06': ['The War of Art', 'Steven Pressfield', 'Make creating a daily practice.'],
    '2.02': ['The Seven Principles for Making Marriage Work', 'John Gottman and Nan Silver', 'Small habits that keep a couple close.'],
    '2.03': ['The Nature Fix', 'Florence Williams', 'Why time outdoors helps.'],
    '2.04': ['Digital Minimalism', 'Cal Newport', 'Decide which screen time is worth keeping.'],
    '2.05': ['Digital Minimalism', 'Cal Newport', 'Decide which screen time is worth keeping.'],
    '3.01': ['Why We Sleep', 'Matthew Walker', 'What sleep does for body and mind.']
  }
  const goalPodcasts = {
    '1.03': ['Deep Questions', 'Cal Newport', 'How to do focused work and leave the rest.'],
    '1.02': ['The Learning Scientists Podcast', 'The Learning Scientists', 'Study methods that research supports.'],
    '1.04': ['The Strength Running Podcast', 'Jason Fitzgerald', 'Training that keeps you healthy.'],
    '1.05': ['What Should I Read Next?', 'Anne Bogel', 'Find a book you will want to finish.'],
    '1.06': ['Song Exploder', 'Hrishikesh Hirway', 'Musicians take one of their songs apart.'],
    '2.02': ['Where Should We Begin?', 'Esther Perel', 'Real couples talk with a therapist.'],
    '2.05': ['Your Undivided Attention', 'Center for Humane Technology', 'Why screens hold you, and how to take your time back.'],
    '3.01': ['The Matt Walker Podcast', 'Matthew Walker', 'Short episodes about sleep.']
  }
  const goalFilms = {
    '1.03': ['Jiro Dreams of Sushi', 'David Gelb', 'A lifetime of getting one craft right.'],
    '1.02': ['Hidden Figures', 'Theodore Melfi', 'What learning opens, against the odds.'],
    '1.04': ['Free Solo', 'Elizabeth Chai Vasarhelyi and Jimmy Chin', 'Years of training for one climb.'],
    '1.05': ['The Booksellers', 'D.W. Young', 'People who live for books.'],
    '1.06': ['Tim’s Vermeer', 'Teller', 'An inventor teaches himself to paint a masterpiece.'],
    '2.03': ['My Octopus Teacher', 'Pippa Ehrlich and James Reed', 'What a year outdoors can change.'],
    '2.05': ['The Social Dilemma', 'Jeff Orlowski', 'How apps are built to keep you looking.'],
    '3.01': ['Sleepless in America', 'John Hoffman', 'What too little sleep does to a country.']
  }
  const goalCourses = {
    '1.03': ['Work Smarter, Not Harder', 'Coursera', 'Plan, prioritise and protect your time.', coursera('Work Smarter, Not Harder')],
    '1.02': ['Learning How to Learn', 'Coursera', 'Study methods that last.', coursera('Learning How to Learn')],
    '1.04': ['Science of Exercise', 'Coursera', 'What training does in your body.', coursera('Science of Exercise')],
    '1.05': ['Literature courses', 'Coursera', 'Read great books with a guide.', coursera('literature')],
    '2.05': ['The Science of Well-Being', 'Coursera', 'Habits that do more for you than a screen.', coursera('The Science of Well-Being')],
    '3.01': ['Sleep: Neurobiology, Medicine, and Society', 'Coursera', 'How sleep works and why it matters.', coursera('Sleep: Neurobiology, Medicine, and Society')]
  }
  // The main books, products and courses of every field. They stand before those of `fields`.
  const first = {
    general: {
      books: [['Atomic Habits', 'James Clear', 'Build the small daily habits that carry a long-term goal.'],
        ['Deep Work', 'Cal Newport', 'Protect focused time and get more from it.'],
        ['So Good They Can’t Ignore You', 'Cal Newport', 'Build rare skills first, then use them to shape your career.'],
        ['Range', 'David Epstein', 'See how broad experience helps when the path is not clear yet.']],
      products: [['Undated daily planner', 'Plan tomorrow’s focus block the evening before.'], ['Visual timer', 'Keep focus blocks and breaks to a fixed length.']],
      courses: [['Learning How to Learn', 'Coursera', 'Study methods that work for any subject.', coursera('Learning How to Learn')],
        ['Toastmasters club', 'Toastmasters International', 'Practise speaking and leading in a local group.', 'https://www.toastmasters.org/Find-a-Club/']]
    },
    software: {
      books: [['The Pragmatic Programmer', 'David Thomas and Andrew Hunt', 'Working habits of strong developers.'],
        ['A Philosophy of Software Design', 'John Ousterhout', 'Keep code simple as it grows.'],
        ['Designing Data-Intensive Applications', 'Martin Kleppmann', 'Understand how large systems store and move data.'],
        ['Refactoring', 'Martin Fowler', 'Improve existing code in small, safe steps.']],
      products: [['Mechanical keyboard', 'More comfortable for long typing sessions.'], ['Adjustable laptop stand', 'Brings the screen to eye level.']],
      courses: [['CS50: Introduction to Computer Science', 'Harvard University', 'A thorough start in programming, with free course material.', 'https://cs50.harvard.edu/x/'],
        ['Software engineering courses', 'Coursera', 'Go deeper in one language or area.', coursera('software engineering')]]
    },
    data: {
      books: [['Python for Data Analysis', 'Wes McKinney', 'Clean and analyse data with pandas.'],
        ['Storytelling with Data', 'Cole Nussbaumer Knaflic', 'Make charts that lead to a decision.'],
        ['Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow', 'Aurélien Géron', 'Build working models step by step.'],
        ['Naked Statistics', 'Charles Wheelan', 'Get the ideas behind statistics without heavy maths.']],
      products: [['Second monitor', 'Keep data and code side by side.'], ['Dotted notebook', 'Sketch charts and questions before you build them.']],
      courses: [['Google Data Analytics Certificate', 'Coursera', 'Entry-level path from spreadsheets to SQL.', 'https://www.coursera.org/professional-certificates/google-data-analytics'],
        ['Machine learning courses', 'Coursera', 'Learn the main methods and practise them.', coursera('machine learning')]]
    },
    design: {
      books: [['The Design of Everyday Things', 'Don Norman', 'Why some things are easy to use and others are not.'],
        ['Don’t Make Me Think', 'Steve Krug', 'A short guide to clear websites and apps.'],
        ['Universal Principles of Design', 'William Lidwell, Kritina Holden and Jill Butler', 'A reference of proven design ideas.'],
        ['Thinking with Type', 'Ellen Lupton', 'Use typography with confidence.']],
      products: [['Drawing tablet', 'Sketch and edit by hand.'], ['Sketchbook', 'Try ten ideas before you pick one.']],
      courses: [['Google UX Design Certificate', 'Coursera', 'Research, wireframes and a portfolio.', coursera('Google UX Design')],
        ['Graphic design courses', 'Coursera', 'Layout, colour and type fundamentals.', coursera('graphic design')]]
    },
    fitness: {
      books: [['Peak Performance', 'Brad Stulberg and Steve Magness', 'Balance hard work and recovery.'],
        ['Endure', 'Alex Hutchinson', 'What sets the limits of endurance.'],
        ['The Champion’s Mind', 'Jim Afremow', 'Mental training for competition.'],
        ['Science and Practice of Strength Training', 'Vladimir Zatsiorsky and William Kraemer', 'The theory behind strength programmes.']],
      products: [['Resistance bands', 'Train anywhere in 20 minutes.'], ['Foam roller', 'A simple routine for rest days.']],
      courses: [['Sport and exercise science courses', 'Coursera', 'Training, nutrition and injury basics.', coursera('exercise science')],
        ['Coaching courses', 'Coursera', 'Help others improve.', coursera('sports coaching')]]
    },
    health: {
      books: [['The Checklist Manifesto', 'Atul Gawande', 'How simple checklists prevent mistakes.'],
        ['How Doctors Think', 'Jerome Groopman', 'Where clinical reasoning goes right and wrong.'],
        ['Being Mortal', 'Atul Gawande', 'What matters to patients near the end of life.'],
        ['When Breath Becomes Air', 'Paul Kalanithi', 'A surgeon’s view from both sides of care.']],
      products: [['Compression socks', 'For long shifts on your feet.'], ['Pocket notebook', 'Capture questions during the day and look them up later.']],
      courses: [['IHI Open School', 'Institute for Healthcare Improvement', 'Online courses in quality and patient safety.', 'https://www.ihi.org/education/ihi-open-school'],
        ['Healthcare courses', 'Coursera', 'Explore a specialty before you commit.', coursera('healthcare')]]
    },
    marketing: {
      books: [['Influence', 'Robert Cialdini', 'The psychology of why people say yes.'],
        ['Made to Stick', 'Chip Heath and Dan Heath', 'Make a message people remember.'],
        ['Building a StoryBrand', 'Donald Miller', 'Explain an offer in plain words.'],
        ['SPIN Selling', 'Neil Rackham', 'Ask better questions in larger sales.']],
      products: [['Ring light', 'Clear video for calls and content.'], ['Wireless clip-on microphone', 'Better sound for video and interviews.']],
      courses: [['Google Digital Marketing & E-commerce Certificate', 'Coursera', 'Search, email, stores and measurement.', 'https://www.coursera.org/professional-certificates/digital-marketing-certificate'],
        ['Negotiation courses and seminars', 'Program on Negotiation, Harvard Law School', 'Live training, online and in person.', 'https://www.pon.harvard.edu/category/courses-and-training/courses-and-training/']]
    },
    finance: {
      books: [['The Psychology of Money', 'Morgan Housel', 'How behaviour shapes money decisions.'],
        ['Financial Intelligence', 'Karen Berman and Joe Knight', 'Read the numbers behind a business.'],
        ['The Intelligent Investor', 'Benjamin Graham', 'The classic text on value investing.'],
        ['Investment Banking', 'Joshua Rosenbaum and Joshua Pearl', 'Valuation and deal methods used on the job.']],
      products: [['Financial calculator', 'Used in many finance courses and exams.'], ['Number pad', 'Faster entry in spreadsheets.']],
      courses: [['Financial Markets', 'Yale University on Coursera', 'How markets and institutions work.', coursera('Financial Markets Yale')],
        ['Financial accounting courses', 'Coursera', 'Read and prepare financial statements.', coursera('financial accounting')]]
    },
    law: {
      books: [['Getting to Yes', 'Roger Fisher, William Ury and Bruce Patton', 'Negotiate on interests instead of positions.'],
        ['Thinking Like a Lawyer', 'Frederick Schauer', 'An introduction to legal reasoning.'],
        ['Legal Writing in Plain English', 'Bryan Garner', 'Write documents people understand.'],
        ['Making Your Case', 'Antonin Scalia and Bryan Garner', 'Build and present an argument.']],
      products: [['Book stand', 'Read heavy texts without holding them.'], ['Page flags and highlighters', 'Mark cases so you find them again.']],
      courses: [['Negotiation courses and seminars', 'Program on Negotiation, Harvard Law School', 'Live training, online and in person.', 'https://www.pon.harvard.edu/category/courses-and-training/courses-and-training/'],
        ['Law courses', 'Coursera', 'Introductions to different areas of law.', coursera('law')]]
    },
    founder: {
      books: [['The Mom Test', 'Rob Fitzpatrick', 'Ask customers questions that give honest answers.'],
        ['The Lean Startup', 'Eric Ries', 'Test an idea before you spend a lot on it.'],
        ['Zero to One', 'Peter Thiel with Blake Masters', 'Think about what makes a company different.'],
        ['The Hard Thing About Hard Things', 'Ben Horowitz', 'Decisions when there is no easy answer.']],
      products: [['Whiteboard', 'Keep the one goal of the week in sight.'], ['Index cards', 'Sort customer interviews by theme.']],
      courses: [['Startup School', 'Y Combinator', 'Lessons for people starting a company.', 'https://www.startupschool.org/about'],
        ['Entrepreneurship courses', 'Coursera', 'From idea to first customers.', coursera('entrepreneurship')]]
    },
    teaching: {
      books: [['Why Don’t Students Like School?', 'Daniel Willingham', 'What cognitive science means for a classroom.'],
        ['Make It Stick', 'Peter Brown, Henry Roediger and Mark McDaniel', 'Learning methods that last.'],
        ['Teach Like a Champion', 'Doug Lemov', 'Concrete techniques for the next lesson.'],
        ['The Courage to Teach', 'Parker Palmer', 'Stay connected to why you teach.']],
      products: [['Document camera', 'Show work live while you explain.'], ['Teacher planner', 'Plan lessons and follow-ups in one place.']],
      courses: [['Learning How to Learn', 'Coursera', 'Study methods you can pass on.', coursera('Learning How to Learn')],
        ['Teaching courses', 'Coursera', 'Lesson design and classroom practice.', coursera('teaching')]]
    },
    creative: {
      books: [['The War of Art', 'Steven Pressfield', 'Get past resistance and start.'],
        ['Bird by Bird', 'Anne Lamott', 'Write one small piece at a time.'],
        ['Steal Like an Artist', 'Austin Kleon', 'Find your own style by learning from others.'],
        ['On Writing', 'Stephen King', 'Part memoir, part toolbox for writers.']],
      products: [['USB microphone', 'Record voice, music or a podcast at home.'], ['Pocket notebook', 'Keep every idea.']],
      courses: [['Creative writing courses', 'Coursera', 'Plot, character, setting and style.', coursera('creative writing')],
        ['Photography and video courses', 'Coursera', 'Work with light, sound and editing.', coursera('photography video')]]
    },
    leader: {
      books: [['The Making of a Manager', 'Julie Zhuo', 'What to do in your first years as a manager.'],
        ['High Output Management', 'Andrew Grove', 'Get results through a team.'],
        ['Radical Candor', 'Kim Scott', 'Give feedback that is kind and clear.'],
        ['The Five Dysfunctions of a Team', 'Patrick Lencioni', 'Find out why a team is stuck.']],
      products: [['Meeting notebook', 'Keep decisions and next steps from one-to-ones.'], ['Desk whiteboard', 'Show the team’s top three priorities.']],
      courses: [['Google Project Management Certificate', 'Coursera', 'Plan, run and close projects.', coursera('Google Project Management')],
        ['Toastmasters club', 'Toastmasters International', 'Practise speaking and leading in a local group.', 'https://www.toastmasters.org/Find-a-Club/']]
    }
  }
  return { programmes, recommendations, recommendedBy, fields, first, time, covers, goalBooks, goalPodcasts, goalFilms, goalCourses }
})()
