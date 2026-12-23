// The larger part of the Resources tab: how top people in each field got there, and what goes with it.
//
// Every fact about a person comes from the page in `source`. Keep it that way when you add someone.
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

  const people = {
    torvalds: { name: 'Linus Torvalds', known: 'Created Linux and Git', school: 'Computer science (MSc), University of Helsinki',
      did: 'Programmed from the age of 11 and wrote his own tools. A textbook on operating systems led him to write Linux.', read: ['Operating Systems: Design and Implementation'], source: 'https://en.wikipedia.org/wiki/Linus_Torvalds' },
    ng: { name: 'Andrew Ng', known: 'Founder of DeepLearning.AI, co-founder of Coursera', school: 'Carnegie Mellon (BS), MIT (MS), Berkeley (PhD)',
      did: 'Advises reading about two research papers a week for a year, and rebuilding the methods yourself.', read: [], source: 'https://www.kdnuggets.com/2019/09/advice-building-machine-learning-career-research-papers-andrew-ng.html' },
    li: { name: 'Fei-Fei Li', known: 'Led ImageNet, the data set that changed computer vision', school: 'Physics at Princeton, electrical engineering at Caltech (PhD)',
      did: 'Focused on large data sets when most of her field worked on the algorithms.', read: [], source: 'https://www.alumni.caltech.edu/fei-fei-li/' },
    scher: { name: 'Paula Scher', known: 'Partner at Pentagram since 1991', school: 'Tyler School of Art (BFA)',
      did: 'Designed up to 150 record covers a year early on. Drew on Art Deco, Russian constructivism and old wood type.', read: [], source: 'https://en.wikipedia.org/wiki/Paula_Scher' },
    ive: { name: 'Jony Ive', known: 'Led design at Apple', school: 'Industrial design, Newcastle Polytechnic',
      did: 'Worked at a small studio first, then joined Apple in 1992. Influenced by the Bauhaus and Dieter Rams.', read: [], source: 'https://en.wikipedia.org/wiki/Jony_Ive' },
    kipchoge: { name: 'Eliud Kipchoge', known: 'Olympic marathon champion', school: '',
      did: 'Reads as part of his routine, and has gone back to Who Moved My Cheese? many times.', read: ['Who Moved My Cheese?', 'Talking to Strangers', 'The Infinite Game'], source: 'https://worldathletics.org/personal-best/culture/eliud-kipchoge-lockdown-reading-list' },
    lebron: { name: 'LeBron James', known: 'Four-time NBA champion', school: '',
      did: 'Treats sleep as his most important recovery, naps on game days, and uses cold plunges, compression and stretching.', read: [], source: 'https://fortune.com/well/article/lebron-james-biohacking-regimen-routine/' },
    gawande: { name: 'Atul Gawande', known: 'Surgeon and author', school: 'Stanford, Oxford, Harvard (MD and MPH)',
      did: 'Asked a retired surgeon to watch him operate and coach him, years into his career.', read: [], source: 'https://www.ted.com/podcasts/surgeon-atul-gawande-wants-everyone-to-have-a-coach-transcript' },
    nightingale: { name: 'Florence Nightingale', known: 'Founder of modern nursing', school: 'Nursing training at Kaiserswerth, Germany',
      did: 'Used statistics to improve care, and was the first woman elected to the Royal Statistical Society.', read: [], source: 'https://nursing.utexas.edu/news/what-florence-nightingale-can-teach-us-about-nursing-today' },
    ogilvy: { name: 'David Ogilvy', known: 'Founder of Ogilvy & Mather', school: '',
      did: 'Said nobody should work in advertising before reading Scientific Advertising seven times.', read: ['Scientific Advertising'], source: 'https://en.wikipedia.org/wiki/Scientific_Advertising' },
    godin: { name: 'Seth Godin', known: 'Author of This Is Marketing', school: '',
      did: 'Recommends books on positioning, new markets and doing creative work.', read: ['Crossing the Chasm', 'Positioning', 'Scientific Advertising', 'The War of Art'], source: 'https://www.shortform.com/best-books/person/seth-godin-recommended-books-reading-list-336' },
    buffett: { name: 'Warren Buffett', known: 'Led Berkshire Hathaway', school: 'Columbia, where Benjamin Graham taught him',
      did: 'Built his approach on The Intelligent Investor, above all chapters 8 and 20.', read: ['The Intelligent Investor'], source: 'https://fs.blog/warren-buffett-the-best-book-on-investing-and-what-it-can-teach-you' },
    dalio: { name: 'Ray Dalio', known: 'Founder of Bridgewater Associates', school: '',
      did: 'Reads history and science to understand markets, and has meditated almost daily since 1969.', read: ['The Lessons of History'], source: 'https://www.cnbc.com/2018/01/24/4-books-that-billionaire-ray-dalio-thinks-everyone-should-read.html' },
    stevenson: { name: 'Bryan Stevenson', known: 'Civil rights lawyer, author of Just Mercy', school: 'Eastern University, Harvard Law and the Harvard Kennedy School',
      did: 'Found his direction while working with the Southern Center for Human Rights.', read: [], source: 'https://en.wikipedia.org/wiki/Bryan_Stevenson' },
    ginsburg: { name: 'Ruth Bader Ginsburg', known: 'US Supreme Court justice', school: 'Cornell',
      did: 'Said a literature course with Vladimir Nabokov taught her to choose words and their order with care.', read: [], source: 'https://www.mentalfloss.com/literature/authors/what-vladimir-nabokov-taught-ruth-bader-ginsburg' },
    bezos: { name: 'Jeff Bezos', known: 'Founder of Amazon', school: '',
      did: 'Amazon’s leaders worked from a shared reading list on customers, focus and how companies fail.', read: ['Sam Walton: Made in America', 'The Innovator’s Dilemma', 'Good to Great', 'The Goal', 'The Mythical Man-Month'], source: 'https://fs.blog/jeff-bezoss-reading-list/' },
    blakely: { name: 'Sara Blakely', known: 'Founder of Spanx', school: '',
      did: 'Listened again and again to Wayne Dyer’s tapes on having no limits, from the age of 16.', read: [], source: 'https://www.fastcompany.com/91537120/sara-blakely-wayne-dyer-spanx-habits-teen-years' },
    khan: { name: 'Sal Khan', known: 'Founder of Khan Academy', school: 'MIT (bachelor’s and MEng), Harvard (MBA)',
      did: 'Started by tutoring his cousin Nadia in 2004.', read: [], source: 'https://en.wikipedia.org/wiki/Sal_Khan' },
    atwell: { name: 'Nancie Atwell', known: 'First winner of the Global Teacher Prize', school: '',
      did: 'Lets students choose their own books. They read about 40 a year.', read: [], source: 'https://en.wikipedia.org/wiki/Nancie_Atwell' },
    king: { name: 'Stephen King', known: 'Author of more than 60 novels', school: '',
      did: 'Wrote 2,000 words a day for years, and reads up to 80 books a year.', read: [], source: 'https://www.mentalfloss.com/literature/authors/stephen-king-daily-routine' },
    morrison: { name: 'Toni Morrison', known: 'Winner of the Nobel Prize in Literature', school: 'Howard (BA), Cornell (MA)',
      did: 'Worked as an editor at Random House and wrote from about five in the morning.', read: [], source: 'https://www.mentalfloss.com/literature/authors/toni-morrison-author-facts' },
    nadella: { name: 'Satya Nadella', known: 'CEO of Microsoft', school: 'Chicago Booth (MBA, weekend programme)',
      did: 'Flew from Seattle to Chicago for his MBA while working. Buys more books and online courses than he can finish.', read: [], source: 'https://news.uchicago.edu/story/microsoft-ceo-honed-business-skills-booth' },
    nooyi: { name: 'Indra Nooyi', known: 'CEO of PepsiCo, 2006 to 2018', school: 'Madras Christian College, IIM Calcutta (MBA), Yale',
      did: 'Spent six years in consulting, then worked at Motorola and ABB before PepsiCo.', read: [], source: 'https://www.womenshistory.org/education-resources/biographies/indra-nooyi' }
  }

  const economist = ['The Economist', '', 'Weekly world news, business and politics.', 'https://www.economist.com/']
  const ft = ['Financial Times', '', 'Daily business and market news.', 'https://www.ft.com/']
  const hbr = ['Harvard Business Review', '', 'Management research in practical articles.', 'https://hbr.org/']
  const wsj = ['The Wall Street Journal', '', 'Daily news on companies and markets.', 'https://www.wsj.com/']
  const goodToGreat = ['Good to Great', 'Jim Collins', 'What companies did that made a lasting jump.']
  const mindset = ['Mindset', 'Carol Dweck', 'Why seeing ability as something you grow changes how you learn.']
  const elements = ['The Elements of Style', 'William Strunk Jr. and E. B. White', 'Short rules for clear sentences.']

  const fields = {
    general: {
      people: ['nadella', 'buffett', 'lebron', 'king'],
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
      people: ['torvalds', 'bezos'],
      books: [['Operating Systems: Design and Implementation', 'Andrew Tanenbaum and Albert Woodhull', 'The textbook behind the start of Linux.'],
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
      people: ['ng', 'li'],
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
      people: ['scher', 'ive'],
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
      people: ['kipchoge', 'lebron'],
      books: [['Who Moved My Cheese?', 'Spencer Johnson', 'A short story about change. Kipchoge keeps returning to it.'],
        ['The Infinite Game', 'Simon Sinek', 'Play for the long term. On Kipchoge’s list.'],
        ['Talking to Strangers', 'Malcolm Gladwell', 'Why we misread people. On Kipchoge’s list.'],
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
      people: ['gawande', 'nightingale'],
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
      people: ['ogilvy', 'godin'],
      books: [['Scientific Advertising', 'Claude Hopkins', 'The book Ogilvy wanted everyone to read seven times.'],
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
      people: ['buffett', 'dalio'],
      books: [['Security Analysis', 'Benjamin Graham and David Dodd', 'The deeper book by Buffett’s teacher.'],
        ['The Essays of Warren Buffett', 'Warren Buffett and Lawrence Cunningham', 'His letters, sorted by subject.'],
        ['Principles', 'Ray Dalio', 'The rules he wrote down for work and life.'],
        ['The Lessons of History', 'Will and Ariel Durant', 'One of the books Dalio recommends to everyone.'],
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
      people: ['stevenson', 'ginsburg'],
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
      people: ['bezos', 'blakely'],
      books: [['Sam Walton: Made in America', 'Sam Walton with John Huey', 'On Amazon’s reading list: the founder of Walmart.'],
        ['The Innovator’s Dilemma', 'Clayton Christensen', 'On Amazon’s reading list: why good companies miss change.'],
        goodToGreat, ['The Goal', 'Eliyahu Goldratt and Jeff Cox', 'On Amazon’s reading list: find the one bottleneck.'],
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
      people: ['khan', 'atwell'],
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
      people: ['king', 'morrison'],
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
      people: ['nadella', 'nooyi'],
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

  // The same for every field: time is what this site is about.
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
  return { programmes, people, fields, time }
})()
