'use strict';

window.FAQ_DATA_PARTS = window.FAQ_DATA_PARTS || [];

window.FAQ_DATA_PARTS.push({
  categories: [
    {
      id: 'event-basics',
      number: 1,
      icon: 'rocket',
      nameEn: 'Event Basics & Getting Started',
      nameTa: 'நிகழ்வு அடிப்படைகள் & தொடக்கம்',
      descEn: 'Understand the event, what to do at the venue, laptops, accounts, and Team ID.',
      descTa: 'நிகழ்வு, இடம், லேப்டாப், கணக்குகள் மற்றும் Team ID பற்றிய அடிப்படை வழிகாட்டி.'
    },
    {
      id: 'login-dashboard',
      number: 2,
      icon: 'log-in',
      nameEn: 'GameHub Login & Dashboard',
      nameTa: 'GameHub உள்நுழைவு & டாஷ்போர்டு',
      descEn: 'How to sign in, view allocated games, understand Game IDs, and fix login issues.',
      descTa: 'உள்நுழைவது, ஒதுக்கப்பட்ட விளையாட்டுகள், Game ID மற்றும் லாகின் சிக்கல்கள்.'
    },
    {
      id: 'software-setup',
      number: 3,
      icon: 'download',
      nameEn: 'Software Installation & Setup',
      nameTa: 'மென்பொருள் நிறுவல் & அமைப்பு',
      descEn: 'Install Google Antigravity, Git, choose a browser, and prepare your project folder.',
      descTa: 'Google Antigravity, Git நிறுவல், browser தேர்வு மற்றும் project folder தயாரிப்பு.'
    }
  ],
  items: [
    // ================= CATEGORY 1: EVENT BASICS (Q001–Q010) =================
    {
      id: 'Q001',
      category: 'event-basics',
      qEn: 'What is this 2D Game Development World Record Event?',
      qTa: 'இந்த 2D Game Development World Record Event என்றால் என்ன?',
      aEn: 'It is a guided college event organized by SoISDS where student teams build unique 2D web games using Google Antigravity, HTML, CSS, JavaScript, and GitHub. Across the event catalog there are 1,750 unique 2D games, and each game has 20 sequential development prompts (Prompts 01–10 for Level 1 and Prompts 11–20 for Level 2).',
      aTa: 'இது SoISDS நடத்தும் ஒரு வழிகாட்டப்பட்ட 2D விளையாட்டு உருவாக்க நிகழ்வு. மாணவர் அணிகள் Google Antigravity, HTML, CSS, JavaScript மற்றும் GitHub பயன்படுத்தி தனித்துவமான 2D web games உருவாக்குகின்றனர். மொத்தம் 1,750 games உள்ளன; ஒவ்வொரு game-க்கும் 20 வரிசையான prompts உள்ளன (Prompts 01–10 Level 1, Prompts 11–20 Level 2).',
      steps: [
        'Log in to GameHub to see your team details and allocated Game IDs.',
        'Read the description, objective, and Level 1 / Level 2 focus for your assigned game.',
        'Open Google Antigravity and build the game sequentially using Prompts 01 to 20.',
        'Test the game in a browser, commit and push your code to GitHub, and submit the repository link in GameHub.'
      ],
      commands: [],
      expectedOutput: 'A working 2-level 2D browser game saved in your GitHub repository and submitted on GameHub.',
      commonMistakes: 'Starting a random game concept instead of your allocated Game ID.',
      troubleshooting: 'If you are unsure which game belongs to your team, check the Team Lookup or Team Workspace dashboard in GameHub.',
      keywords: ['event', 'world record', '2d game', 'about', 'soisds', '1750 games', 'overview', 'start here', 'nigalvu enna'],
      related: ['Q002', 'Q003', 'Q016', 'Q063']
    },
    {
      id: 'Q002',
      category: 'event-basics',
      qEn: 'What should I do immediately after reaching the venue?',
      qTa: 'நிகழ்வு இடத்திற்கு வந்த உடனே என்ன செய்ய வேண்டும்?',
      aEn: 'Complete your basic setup first so you can begin development smoothly without losing time.',
      aTa: 'நேரத்தை வீணாக்காமல் தொடங்க முதலில் அடிப்படை அமைப்புகளை முடித்துக்கொள்ளுங்கள்.',
      steps: [
        'Find your assigned seat or laboratory computer and confirm internet connectivity.',
        'Open GameHub (https://2dgame-henna.vercel.app/) in Chrome or Edge.',
        'Verify your Team ID, allocated Game IDs, and assigned Faculty Mentor.',
        'Confirm you can sign in to Google Antigravity and GitHub.',
        'Open "My Development Checklist" in this Help Center to track each step.'
      ],
      commands: [],
      expectedOutput: 'Active internet, GameHub open with your team visible, Antigravity and GitHub ready to use.',
      commonMistakes: 'Waiting until the first build session starts to discover a missing password or offline Wi-Fi.',
      troubleshooting: 'Report seating, power, or network issues immediately to your room volunteer or faculty coordinator.',
      keywords: ['venue', 'first step', 'arrival', 'start here', 'checklist', 'setup', 'vantha udane'],
      related: ['Q008', 'Q011', 'Q021', 'Q033']
    },
    {
      id: 'Q003',
      category: 'event-basics',
      qEn: 'Do I need previous programming knowledge?',
      qTa: 'எனக்கு முன் programming அறிவு தேவையா?',
      aEn: 'No prior programming experience is required. The event is designed for complete beginners. Google Antigravity helps generate code from your typed prompts, and this Help Center guides you step by step through running the game, using Git, and pushing to GitHub.',
      aTa: 'இல்லை. முன் programming அறிவு தேவையில்லை. முழு beginners-க்கும் இது வடிவமைக்கப்பட்டுள்ளது. நீங்கள் type செய்யும் prompts மூலம் Google Antigravity code உருவாக்க உதவும். Run, Git, GitHub படிகள் அனைத்தும் இந்த Help Center-ல் எளிமையாக உள்ளன.',
      steps: [
        'Read your game description and objective slowly so you understand what the player should do.',
        'Type Prompts 01–20 one by one in order inside Antigravity.',
        'After each prompt, open the game in your browser and test what changed.',
        'Ask a mentor or check this FAQ whenever you see an unfamiliar message.'
      ],
      commands: [],
      expectedOutput: 'Steady progress through Level 1 and Level 2 even if this is your very first coding project.',
      commonMistakes: 'Skipping browser testing because you assume the generated code automatically works.',
      troubleshooting: 'Use the "HTML, CSS & JS Basics" and "Antigravity & Game Errors" sections whenever something looks confusing.',
      keywords: ['beginner', 'no coding', 'programming knowledge', 'zero experience', 'first year', 'coding theriyuma'],
      related: ['Q021', 'Q061', 'Q071', 'Q081']
    },
    {
      id: 'Q004',
      category: 'event-basics',
      qEn: 'What software should I install before the event?',
      qTa: 'நிகழ்விற்கு முன் என்ன மென்பொருள்கள் (software) நிறுவ வேண்டும்?',
      aEn: 'You mainly need three free tools: Google Antigravity (to build your game with AI), Git (to track changes and push code), and a modern browser such as Google Chrome or Microsoft Edge (to run and test your game).',
      aTa: 'முக்கியமாக மூன்று இலவச கருவிகள் போதும்: Google Antigravity (AI மூலம் game உருவாக்க), Git (code changes சேமித்து push செய்ய), மற்றும் Google Chrome அல்லது Microsoft Edge browser (game run செய்து test செய்ய).',
      steps: [
        'Install Google Antigravity from its official website.',
        'Install Git from the official Git website (https://git-scm.com/).',
        'Ensure Google Chrome or Microsoft Edge is installed and updated.',
        'Create or confirm your Google account and GitHub account before arriving.'
      ],
      commands: [
        { label: 'Verify Git installation', cmd: 'git --version', note: 'Should print a version number like git version 2.x.x' }
      ],
      expectedOutput: 'Antigravity opens cleanly, Git responds with a version number, and Chrome/Edge launches.',
      commonMistakes: 'Downloading installers from unofficial third-party websites.',
      troubleshooting: 'If you are using a college lab PC and cannot install software, ask the lab administrator or technical coordinator.',
      keywords: ['software', 'install', 'tools', 'prerequisites', 'before event', 'enna install'],
      related: ['Q022', 'Q024', 'Q028', 'Q030']
    },
    {
      id: 'Q005',
      category: 'event-basics',
      qEn: 'Can I use my personal laptop?',
      qTa: 'என்னுடைய சொந்த laptop பயன்படுத்தலாமா?',
      aEn: 'Personal laptops are commonly supported when they have working Wi-Fi, a modern browser, Git, and Google Antigravity installed. Always confirm venue-specific power and Wi-Fi guidelines with your event coordinator.',
      aTa: 'நல்ல Wi-Fi, browser, Git மற்றும் Google Antigravity நிறுவப்பட்டிருந்தால் சொந்த laptop பயன்படுத்தலாம். Power socket மற்றும் Wi-Fi விதிகளை உங்கள் event coordinator-யிடம் உறுதி செய்து கொள்ளுங்கள்.',
      steps: [
        'Charge your laptop fully and bring your charger.',
        'Install Antigravity, Git, and Chrome/Edge before coming to the venue.',
        'Connect to the venue Wi-Fi provided by organizers.',
        'Test opening GameHub, GitHub, and Antigravity.'
      ],
      commands: [],
      expectedOutput: 'Your personal laptop is connected, charged, and ready for the entire session.',
      commonMistakes: 'Forgetting the laptop charger or running out of disk space.',
      troubleshooting: 'If venue Wi-Fi is unavailable on your laptop, inform the technical coordinator immediately.',
      keywords: ['personal laptop', 'own laptop', 'charger', 'wifi', 'bring laptop'],
      related: ['Q004', 'Q006', 'Q007']
    },
    {
      id: 'Q006',
      category: 'event-basics',
      qEn: 'Can I use a college laboratory computer?',
      qTa: 'கல்லூரி lab computer பயன்படுத்தலாமா?',
      aEn: 'Yes, if a lab computer is assigned to you. Because lab PCs are shared computers, always configure Git with --local (not --global) inside your project folder and remember to sign out of GitHub, Gmail, and Antigravity before leaving.',
      aTa: 'ஆம், உங்களுக்கு lab computer ஒதுக்கப்பட்டிருந்தால் பயன்படுத்தலாம். இது shared computer என்பதால் Git config-ஐ --local ஆக உங்கள் project folder-க்குள் மட்டும் செய்யுங்கள். கிளம்பும் முன் GitHub, Gmail மற்றும் Antigravity கணக்குகளிலிருந்து கட்டாயம் sign out செய்யுங்கள்.',
      steps: [
        'Check that Chrome/Edge, Git, and Antigravity are available on the lab PC.',
        'Create your project folder inside a writable directory (for example Documents or Desktop).',
        'Use git config --local instead of --global so your identity applies only to your project.',
        'Sign out of all personal accounts before leaving the venue.'
      ],
      commands: [
        { label: 'Shared PC local Git identity', cmd: 'git config --local user.name "Your Name"\ngit config --local user.email "your-email@example.com"', note: 'Run inside your project folder' }
      ],
      expectedOutput: 'Safe isolated setup on a shared computer without exposing your accounts to the next student.',
      commonMistakes: 'Leaving your GitHub or Google account signed in on a shared lab PC.',
      troubleshooting: 'If an installer or folder is blocked, ask the lab assistant or faculty coordinator.',
      keywords: ['lab computer', 'college pc', 'shared computer', 'lab system', 'sign out'],
      related: ['Q047', 'Q030', 'Q150']
    },
    {
      id: 'Q007',
      category: 'event-basics',
      qEn: 'Can I use my personal Gmail account?',
      qTa: 'என்னுடைய சொந்த Gmail கணக்கைப் பயன்படுத்தலாமா?',
      aEn: 'Yes, you can typically use your personal Gmail account to sign in to Google Antigravity and to register/verify your GitHub account unless your department instructs you to use an institutional email.',
      aTa: 'ஆம், உங்கள் துறை (department) college email கட்டாயம் என்று சொல்லாத வரை Google Antigravity மற்றும் GitHub கணக்கிற்கு உங்கள் சொந்த Gmail பயன்படுத்தலாம்.',
      steps: [
        'Confirm you know your Gmail password and have 2-step verification (phone) accessible.',
        'Keep one consistent email address for GitHub verification and Git commits.',
        'On shared lab PCs, always sign out of Gmail when you finish.'
      ],
      commands: [],
      expectedOutput: 'Smooth sign-in to Antigravity and verified GitHub account.',
      commonMistakes: 'Using an email address you cannot open right now to receive verification codes.',
      troubleshooting: 'If you cannot access your Gmail verification email, ask your coordinator for guidance before proceeding.',
      keywords: ['gmail', 'google account', 'personal email', 'institutional email'],
      related: ['Q034', 'Q035', 'Q052']
    },
    {
      id: 'Q008',
      category: 'event-basics',
      qEn: 'What is my Team ID and where can I find it?',
      qTa: 'என்னுடைய Team ID என்றால் என்ன, அதை எங்கே பார்ப்பது?',
      aEn: 'Your Team ID is the unique code assigned to your team (for example T001 or T129). It links your team to your department, faculty mentor, allocated Game IDs, and Team Workspace.',
      aTa: 'Team ID என்பது உங்கள் அணிக்கு ஒதுக்கப்பட்ட தனித்துவமான குறியீடு (உதாரணம்: T001 அல்லது T129). இது உங்கள் department, faculty mentor, ஒதுக்கப்பட்ட Game IDs மற்றும் Workspace அனைத்தையும் இணைக்கிறது.',
      steps: [
        'Open GameHub and click "Team Lookup" in the top navigation.',
        'Or check the official team roster / mentor list shared by your department coordinator.',
        'Enter your Team ID (e.g., T129) to confirm your leader name, department, and mentor.'
      ],
      commands: [],
      expectedOutput: 'Your exact Team ID displayed along with your leader name, department, and mentor.',
      commonMistakes: 'Confusing your Register Number with your Team ID.',
      troubleshooting: 'If your Team ID is missing from the roster, contact your faculty mentor or event admin.',
      keywords: ['team id', 't001', 't129', 'find team', 'roster', 'team number'],
      related: ['Q011', 'Q015', 'Q016']
    },
    {
      id: 'Q009',
      category: 'event-basics',
      qEn: 'What are the responsibilities of a team leader?',
      qTa: 'Team Leader-ன் பொறுப்புகள் என்ன?',
      aEn: 'The team leader logs in to the Team Workspace, checks all allocated games, coordinates work fairly among teammates, verifies GitHub repository connections, tracks progress, and submits the final repository links before the deadline.',
      aTa: 'Team Leader Team Workspace-ல் login செய்து, ஒதுக்கப்பட்ட games-ஐப் பார்த்து, அணியினருக்கு வேலைகளைப் பிரித்துக் கொடுத்து, GitHub connection மற்றும் progress-ஐக் கவனித்து, இறுதியாக repository link-ஐ submit செய்ய வேண்டும்.',
      steps: [
        'Activate and keep your Team Workspace login secure (do not share passwords publicly).',
        'Review all allocated games and confirm each Game ID.',
        'Divide work clearly so teammates do not overwrite the same file.',
        'Verify commits appear on GitHub and submit the correct repository link on GameHub.'
      ],
      commands: [],
      expectedOutput: 'Clear team coordination, timely commits, and a verified final submission.',
      commonMistakes: 'Waiting until the last minute to connect GitHub or test the game.',
      troubleshooting: 'If a team leader is absent or locked out, inform your faculty mentor or event coordinator.',
      keywords: ['team leader', 'responsibility', 'role', 'leader duty', 'poruppu'],
      related: ['Q011', 'Q131', 'Q140', 'Q144']
    },
    {
      id: 'Q010',
      category: 'event-basics',
      qEn: 'What should I do if I do not understand the instructions?',
      qTa: 'வழிமுறைகள் (instructions) புரியவில்லை என்றால் என்ன செய்வது?',
      aEn: 'Do not guess or rush. Search this Help Center first (both English and Tanglish keywords work), then ask your teammate, assigned Faculty Mentor, or a room volunteer.',
      aTa: 'அவசரப்பட்டு தவறாகச் செய்ய வேண்டாம். முதலில் இந்த Help Center-ல் search செய்து பாருங்கள் (English மற்றும் Tanglish வார்த்தைகளிலும் தேடலாம்). பிறகும் புரியவில்லை என்றால் உங்கள் Faculty Mentor அல்லது volunteer-யிடம் கேளுங்கள்.',
      steps: [
        'Use the search bar at the top of the FAQ & Help Center with a short keyword.',
        'Switch the language toggle to Tamil if a Tamil explanation is easier.',
        'Note the exact error message or step number before asking a coordinator.',
        'Show your screen clearly to your faculty mentor or technical volunteer.'
      ],
      commands: [],
      expectedOutput: 'Clear understanding of the step before you continue building.',
      commonMistakes: 'Deleting files or restarting the whole project when stuck on a small step.',
      troubleshooting: 'Keep screenshots or the exact wording of any error message to help mentors fix it faster.',
      keywords: ['help', 'confused', 'dont understand', 'mentor', 'support', 'puriyala', 'doubt'],
      related: ['Q002', 'Q120', 'Q130']
    },

    // ================= CATEGORY 2: GAMEHUB LOGIN & DASHBOARD (Q011–Q020) =================
    {
      id: 'Q011',
      category: 'login-dashboard',
      qEn: 'How do I log in to GameHub?',
      qTa: 'GameHub-ல் எவ்வாறு login செய்வது?',
      aEn: 'Open the official GameHub URL, click "Workspace Login" in the top bar, and sign in with your Team ID / credentials provided by the organizers.',
      aTa: 'அதிகாரப்பூர்வ GameHub இணையதளத்தைத் திறந்து, மேலே உள்ள "Workspace Login" button-ஐ click செய்து, உங்கள் Team ID மற்றும் credentials பயன்படுத்தி login செய்யுங்கள்.',
      steps: [
        'Open https://2dgame-henna.vercel.app/ in Chrome or Edge.',
        'Click "Workspace Login" in the navigation bar.',
        'If it is your first time, choose the Activate tab (if shown) and follow the prompts.',
        'Enter your Team ID / username and password, then click Sign In.',
        'Wait for the Team Leader Workspace dashboard to load.'
      ],
      commands: [],
      expectedOutput: 'You land on your Team Workspace showing your Team ID, department, and allocated games.',
      commonMistakes: 'Entering your credentials on the Admin, Mentor, HOD, or Observer login page by mistake.',
      troubleshooting: 'Make sure you are on "Workspace Login" (Team Leader login) and check for extra spaces in your Team ID.',
      keywords: ['login', 'sign in', 'workspace login', 'gamehub', 'login agala', 'how to login'],
      related: ['Q012', 'Q013', 'Q014', 'Q020']
    },
    {
      id: 'Q012',
      category: 'login-dashboard',
      qEn: 'What is the difference between Student and Team Login?',
      qTa: 'Student (Team Lookup) மற்றும் Team Login-க்கு என்ன வித்தியாசம்?',
      aEn: 'Team Lookup (Student Portal) is a quick read-only lookup page where anyone can enter a Team ID to see team info and allocated games. Team Login (Team Workspace) is the authenticated Team Leader dashboard where you view Development Prompts, track progress, connect GitHub, manage tasks, and submit your project.',
      aTa: 'Team Lookup (Student Portal) என்பது Team ID உள்ளிட்டு game விவரங்களைப் பார்க்கும் சாதாரண பக்கம். Team Login (Team Workspace) என்பது password உடன் login செய்யும் Team Leader டாஷ்போர்டு; இதில் Development Prompts, progress, GitHub connection மற்றும் submission வசதிகள் உள்ளன.',
      steps: [
        'Use "Team Lookup" if you only want to quickly check your allocated games.',
        'Use "Workspace Login" as the Team Leader to access prompts, GitHub, tasks, and submissions.'
      ],
      commands: [],
      expectedOutput: 'You know which page to open depending on whether you are viewing or submitting.',
      commonMistakes: 'Trying to find Development Prompts or submit a repository from the public Lookup page.',
      troubleshooting: 'If you are the Team Leader and do not see the Development Prompts tab, make sure you signed in via Workspace Login.',
      keywords: ['student login', 'team login', 'difference', 'lookup', 'workspace'],
      related: ['Q011', 'Q015', 'Q062']
    },
    {
      id: 'Q013',
      category: 'login-dashboard',
      qEn: 'Where can I find my login credentials?',
      qTa: 'என்னுடைய login credentials எங்கே கிடைக்கும்?',
      aEn: 'Official login credentials and activation details are distributed only by the event organizers or your department faculty mentor. Never share your password publicly or with other teams.',
      aTa: 'உங்கள் login credentials மற்றும் activation விவரங்களை நிகழ்வு ஏற்பாட்டாளர்கள் அல்லது உங்கள் Faculty Mentor மட்டுமே வழங்குவார்கள். உங்கள் password-ஐ மற்ற அணிகளுடன் பகிர வேண்டாம்.',
      steps: [
        'Check the official communication channel or instruction slip given by your department.',
        'Confirm your Team ID matches the Team Roster.',
        'Activate your account if you were given first-time activation details.'
      ],
      commands: [],
      expectedOutput: 'Valid Team Leader credentials ready to use in Workspace Login.',
      commonMistakes: 'Using a teammate’s Register Number or a guessed password repeatedly (which may temporarily lock login).',
      troubleshooting: 'Contact your assigned Faculty Mentor or Admin coordinator if you have not received your credentials.',
      keywords: ['credentials', 'password', 'username', 'where to find', 'activation'],
      related: ['Q011', 'Q014', 'Q009']
    },
    {
      id: 'Q014',
      category: 'login-dashboard',
      qEn: 'What should I do if my password is incorrect?',
      qTa: 'Password தவறு என்று வந்தால் என்ன செய்வது?',
      aEn: 'Double-check spelling, Caps Lock, and trailing spaces first. If you still cannot sign in after a couple of tries, stop retrying and ask your Faculty Mentor or Admin coordinator to verify or reset your account.',
      aTa: 'Caps Lock, spelling மற்றும் கூடுதல் spaces உள்ளதா என்று முதலில் சரிபாருங்கள். 2 முறை முயற்சித்தும் வரவில்லை என்றால் தொடர்ந்து try செய்யாமல் உங்கள் Faculty Mentor அல்லது Admin-யிடம் கேளுங்கள்.',
      steps: [
        'Check that Caps Lock is OFF.',
        'Retype your Team ID (e.g., T129) and password carefully.',
        'Verify you are on the Team Workspace Login page, not Admin/Mentor login.',
        'If it still fails, request a password reset or activation check from your coordinator.'
      ],
      commands: [],
      expectedOutput: 'Successful login without triggering a temporary lockout.',
      commonMistakes: 'Trying the wrong password 10 times in a row.',
      troubleshooting: 'Too many failed attempts can trigger rate limiting; wait a minute or ask Admin to unlock your account.',
      keywords: ['wrong password', 'incorrect', 'invalid credentials', 'reset password', 'login fail', 'login agala'],
      related: ['Q011', 'Q013', 'Q020']
    },
    {
      id: 'Q015',
      category: 'login-dashboard',
      qEn: 'How do I check my allocated games?',
      qTa: 'எனக்கு ஒதுக்கப்பட்ட (allocated) games-ஐ எவ்வாறு பார்ப்பது?',
      aEn: 'You can view all games allocated to your team inside Team Lookup or on the Project Overview tab after signing in to your Team Workspace.',
      aTa: 'Team Lookup பக்கத்திலோ அல்லது Team Workspace-ல் login செய்த பின் "Project Overview" tab-லோ உங்கள் அணிக்கு ஒதுக்கப்பட்ட அனைத்து games-ஐயும் பார்க்கலாம்.',
      steps: [
        'Open GameHub and log in to your Team Workspace (or open Team Lookup).',
        'Scroll to the "Allocated Games" section on Project Overview.',
        'Note each Game ID, title, genre, difficulty, and click "View Development Prompts" to start a game.'
      ],
      commands: [],
      expectedOutput: 'A clear list of your team’s allocated games (typically 6 or 7 games per team).',
      commonMistakes: 'Looking at the general 1,750 Game Catalog instead of your team’s own allocated games.',
      troubleshooting: 'If the allocated games list is empty, see FAQ Q018.',
      keywords: ['allocated games', 'my games', 'assigned games', 'check games', 'en game ethu'],
      related: ['Q016', 'Q017', 'Q018', 'Q062']
    },
    {
      id: 'Q016',
      category: 'login-dashboard',
      qEn: 'What is a Game ID?',
      qTa: 'Game ID என்றால் என்ன?',
      aEn: 'A Game ID is a unique 5-character identifier such as G0001 or G0062 assigned to each of the 1,750 games. It connects your allocated game card, its description, its exact 20 Development Prompts, and your GitHub repository mapping.',
      aTa: 'Game ID என்பது 1,750 games-ல் ஒவ்வொன்றிற்கும் வழங்கப்படும் தனித்துவமான குறியீடு (உதாரணம்: G0001, G0062). இது உங்கள் game விவரங்கள், 20 Development Prompts மற்றும் GitHub repository இணைப்பை அடையாளம் காட்டுகிறது.',
      steps: [
        'Look for the purple badge starting with "G" (like G0062) on your allocated game card.',
        'Use that Game ID when naming your repository and checking prompts.'
      ],
      commands: [],
      expectedOutput: 'Exact matching between your allocated game, your 20 prompts, and your repo name.',
      commonMistakes: 'Typing the letter O instead of the number 0 (for example GO062 instead of G0062).',
      troubleshooting: 'Always copy down the Game ID carefully with the letter G followed by 4 digits.',
      keywords: ['game id', 'g0001', 'code', 'identifier', 'unique game'],
      related: ['Q015', 'Q039', 'Q062']
    },
    {
      id: 'Q017',
      category: 'login-dashboard',
      qEn: 'How do I view my game description and objective?',
      qTa: 'என் game-ன் description மற்றும் objective-ஐ எங்கே பார்ப்பது?',
      aEn: 'Select your allocated game in the Team Workspace Project Overview or inside the Development Prompts tab. The game card displays the title, genre, difficulty, description, objective, Level 1 focus, and Level 2 focus.',
      aTa: 'Team Workspace-ன் Project Overview அல்லது Development Prompts tab-ல் உங்கள் game-ஐத் தேர்ந்தெடுத்தால் title, genre, difficulty, description, objective, Level 1 focus மற்றும் Level 2 focus அனைத்தையும் பார்க்கலாம்.',
      steps: [
        'Log in to Team Workspace.',
        'Choose your game in the "Primary Allocated Game" card or click "View Development Prompts".',
        'Read the description, objective, and Level 1 / Level 2 focus before typing Prompt 01.'
      ],
      commands: [],
      expectedOutput: 'Clear understanding of what the player must do to win your game.',
      commonMistakes: 'Skipping the description and relying only on the game title.',
      troubleshooting: 'If you cannot see the details, refresh the page and ensure you are signed in.',
      keywords: ['description', 'objective', 'game details', 'core mechanic', 'level focus'],
      related: ['Q015', 'Q062', 'Q082']
    },
    {
      id: 'Q018',
      category: 'login-dashboard',
      qEn: 'What should I do if my allocated game is missing?',
      qTa: 'என் allocated game காணவில்லை என்றால் என்ன செய்வது?',
      aEn: 'First verify that you typed your exact Team ID and that the allocation has been published. If it is still missing or incorrect, report it immediately to your Faculty Mentor or Admin coordinator—do not pick a random game on your own.',
      aTa: 'முதலில் உங்கள் Team ID சரியாக உள்ளதா மற்றும் allocation publish ஆகியுள்ளதா என்று சரிபாருங்கள். அப்போதும் game காணவில்லை என்றால் உடனே Faculty Mentor அல்லது Admin-யிடம் சொல்லுங்கள். நீங்களாக வேறு game தேர்வு செய்ய வேண்டாம்.',
      steps: [
        'Refresh the browser page (F5 or Ctrl+R).',
        'Check Team Lookup with your exact Team ID (e.g., T001).',
        'Confirm you are logged in to the correct team account.',
        'If still missing, inform your Faculty Mentor or Event Admin with your Team ID.'
      ],
      commands: [],
      expectedOutput: 'Official confirmation of your team’s allocated games from the published list.',
      commonMistakes: 'Developing a game from the catalog that belongs to another team.',
      troubleshooting: 'Admins can verify the published allocation record and refresh your workspace mapping.',
      keywords: ['missing game', 'no games', 'allocation missing', 'empty list', 'game kanom'],
      related: ['Q008', 'Q015', 'Q020']
    },
    {
      id: 'Q019',
      category: 'login-dashboard',
      qEn: 'Why is my dashboard showing zero progress?',
      qTa: 'என் டாஷ்போர்டில் ஏன் 0% progress காட்டுகிறது?',
      aEn: 'Progress starts at 0% until you complete workspace tasks, milestones, mark Development Prompts completed, push GitHub commits, or receive faculty updates. Note that your manual checklist does NOT change official faculty evaluation scores.',
      aTa: 'Tasks, milestones, prompt steps, GitHub commits அல்லது faculty review முடிக்கும் வரை progress 0% என்றே காட்டும். உங்கள் manual checklist-ஐ tick செய்தால் official evaluation score மாறாது.',
      steps: [
        'Check whether your tasks and milestones are marked Completed.',
        'In Development Prompts, click "Mark Completed ✓" after finishing and testing each step.',
        'Confirm your GitHub repository is connected and has pushed commits.',
        'Ask your mentor when the next faculty progress review will be updated.'
      ],
      commands: [],
      expectedOutput: 'Progress updates accurately as real work is saved and synced.',
      commonMistakes: 'Expecting official score or GitHub stats to increase without pushing commits to GitHub.',
      troubleshooting: 'If commits are pushed on GitHub but not visible in GameHub, see FAQ Q120.',
      keywords: ['zero progress', '0%', 'not updating', 'progress', 'score'],
      related: ['Q108', 'Q120', 'Q146']
    },
    {
      id: 'Q020',
      category: 'login-dashboard',
      qEn: 'What should I do if the website is not loading?',
      qTa: 'GameHub website load ஆகவில்லை என்றால் என்ன செய்வது?',
      aEn: 'Check your internet connection first, wait a few seconds (the backend server can occasionally wake up from idle), and refresh the page. Avoid repeatedly hammering refresh.',
      aTa: 'முதலில் internet connection உள்ளதா என்று பாருங்கள். சில வினாடிகள் காத்திருந்து (backend server தொடங்க நேரம் எடுக்கலாம்) page-ஐ refresh செய்யுங்கள்.',
      steps: [
        'Test opening another website (or check the Wi-Fi icon) to confirm internet works.',
        'Double-check the URL: https://2dgame-henna.vercel.app/.',
        'Press Ctrl+Shift+R (Cmd+Shift+R on Mac) to perform a hard refresh.',
        'Try opening the site in a Chrome/Edge Incognito window.',
        'If it still fails, inform your technical coordinator.'
      ],
      commands: [],
      expectedOutput: 'GameHub loads cleanly and responds to login requests.',
      commonMistakes: 'Typing a wrong URL or trying to load the site while disconnected from Wi-Fi.',
      troubleshooting: 'If you see a 503 or timeout message, wait 30–60 seconds and try once more.',
      keywords: ['website not loading', 'site down', 'blank page', 'error', 'network', 'load agala'],
      related: ['Q011', 'Q120']
    },

    // ================= CATEGORY 3: SOFTWARE INSTALLATION (Q021–Q030) =================
    {
      id: 'Q021',
      category: 'software-setup',
      qEn: 'What is Google Antigravity?',
      qTa: 'Google Antigravity என்றால் என்ன?',
      aEn: 'Google Antigravity is an AI-powered development workspace/IDE where you open your project folder, chat with an AI coding agent using your assigned prompts, review generated code changes, and run terminal commands for Git and testing.',
      aTa: 'Google Antigravity என்பது ஒரு AI-powered development workspace. இதில் உங்கள் project folder-ஐத் திறந்து, assigned prompts மூலம் AI agent உடன் பேசி code உருவாக்கி, terminal மூலம் Git மற்றும் testing செய்யலாம்.',
      steps: [
        'Open Google Antigravity on your computer.',
        'Sign in with your Google account.',
        'Open your game project folder as a workspace.',
        'Use the AI Agent window for your 20 prompts and the built-in terminal for Git commands.'
      ],
      commands: [],
      expectedOutput: 'An editor showing your project files, AI Agent panel, and integrated terminal.',
      commonMistakes: 'Working without opening a specific project folder first.',
      troubleshooting: 'See Category 6 ("Antigravity Login & Workspace") if you need help signing in or opening a folder.',
      keywords: ['antigravity', 'google antigravity', 'ide', 'ai tool', 'what is antigravity'],
      related: ['Q022', 'Q051', 'Q053', 'Q055']
    },
    {
      id: 'Q022',
      category: 'software-setup',
      qEn: 'How do I download and install Antigravity?',
      qTa: 'Google Antigravity-ஐ எவ்வாறு download செய்து install செய்வது?',
      aEn: 'Download the official installer matching your operating system (Windows, macOS, or Linux) from Google’s official Antigravity page, run the installer, and launch the app.',
      aTa: 'உங்கள் operating system-க்கு (Windows, macOS, Linux) ஏற்ற அதிகாரப்பூர்வ Google Antigravity installer-ஐ download செய்து, install செய்து open செய்யுங்கள்.',
      steps: [
        'Open your browser and go to the official Google Antigravity download page.',
        'Select the installer for your OS (Windows / macOS / Linux).',
        'Run the downloaded installer and follow the on-screen instructions.',
        'Launch Antigravity after installation finishes.'
      ],
      commands: [],
      expectedOutput: 'Antigravity opens and displays the Sign In screen.',
      commonMistakes: 'Downloading from an unofficial website or running an installer meant for another OS.',
      troubleshooting: 'If Windows/macOS blocks installation due to permissions, see FAQ Q030.',
      keywords: ['download antigravity', 'install antigravity', 'setup ide', 'installer'],
      related: ['Q021', 'Q030', 'Q051']
    },
    {
      id: 'Q023',
      category: 'software-setup',
      qEn: 'What is Git and why do I need it?',
      qTa: 'Git என்றால் என்ன, அது ஏன் தேவை?',
      aEn: 'Git is a free version control tool that records snapshots (commits) of your game files as you build. It lets you save your progress safely after each phase and upload (push) your work to GitHub so evaluators and GameHub can verify it.',
      aTa: 'Git என்பது உங்கள் game files-ன் மாற்றங்களை (commits) பதிவு செய்யும் ஒரு இலவச version control tool. ஒவ்வொரு கட்டத்திற்குப் பிறகும் உங்கள் progress-ஐ பாதுகாப்பாக சேமித்து GitHub-க்கு push செய்ய இது தேவை.',
      steps: [
        'Install Git on your computer.',
        'Initialize a repository (or clone your existing repo) in your project folder.',
        'Commit your changes after each phase and push them to GitHub.'
      ],
      commands: [
        { label: 'Check Git installation', cmd: 'git --version', note: 'Confirms Git is installed and ready' }
      ],
      expectedOutput: 'You can track every phase of your game safely and push updates to GitHub.',
      commonMistakes: 'Saving files only on the computer without committing or pushing to GitHub.',
      troubleshooting: 'If Git is not installed yet, see FAQ Q024.',
      keywords: ['what is git', 'git', 'version control', 'why git'],
      related: ['Q024', 'Q025', 'Q032', 'Q101']
    },
    {
      id: 'Q024',
      category: 'software-setup',
      qEn: 'How do I download and install Git?',
      qTa: 'Git-ஐ எவ்வாறு download செய்து install செய்வது?',
      aEn: 'Download Git from the official website https://git-scm.com/downloads and complete the installer using the default recommended options.',
      aTa: 'https://git-scm.com/downloads என்ற அதிகாரப்பூர்வ இணையதளத்திலிருந்து Git-ஐ download செய்து, default options-உடன் install செய்யுங்கள்.',
      steps: [
        'Visit https://git-scm.com/downloads in your browser.',
        'Download the installer for Windows, macOS, or Linux.',
        'Run the installer and keep the recommended default settings.',
        'Close and reopen your terminal or Antigravity after installation finishes.',
        'Run git --version to confirm installation.'
      ],
      commands: [
        { label: 'Verify Git', cmd: 'git --version', note: 'Example output: git version 2.45.x' }
      ],
      expectedOutput: 'The terminal displays the installed Git version number.',
      commonMistakes: 'Forgetting to restart the terminal/Antigravity after installing Git.',
      troubleshooting: 'If you still see "git is not recognized", see FAQ Q111.',
      keywords: ['download git', 'install git', 'git scm', 'setup git'],
      related: ['Q025', 'Q030', 'Q111']
    },
    {
      id: 'Q025',
      category: 'software-setup',
      qEn: 'How do I check whether Git is installed?',
      qTa: 'Git install ஆகியுள்ளதா என்று எவ்வாறு சரிபார்ப்பது?',
      aEn: 'Open your terminal (inside Antigravity or Windows PowerShell / macOS Terminal) and run git --version.',
      aTa: 'Antigravity terminal அல்லது Windows PowerShell / macOS Terminal திறந்து git --version என்று type செய்யுங்கள்.',
      steps: [
        'Open the terminal in Antigravity (Terminal → New Terminal).',
        'Type git --version and press Enter.',
        'If a version number appears, Git is installed and ready.'
      ],
      commands: [
        { label: 'Check Git version', cmd: 'git --version', note: 'Works on Windows, macOS, and Linux' }
      ],
      expectedOutput: 'git version 2.x.x (exact number depends on your installed version).',
      commonMistakes: 'Typing git-version without a space before --version.',
      troubleshooting: 'If the command is not found, install Git (Q024) and restart Antigravity.',
      keywords: ['check git', 'git version', 'installed', 'git irukka'],
      related: ['Q024', 'Q042', 'Q043', 'Q111']
    },
    {
      id: 'Q026',
      category: 'software-setup',
      qEn: 'Do I need Python for HTML-based game development?',
      qTa: 'HTML game உருவாக்க Python தேவையா?',
      aEn: 'No. Standard HTML, CSS, and JavaScript 2D games run directly in your web browser without Python. You only need Python if you choose to run a simple optional local static server or if your specific prompt explicitly requires it.',
      aTa: 'இல்லை. சாதாரண HTML, CSS, JavaScript 2D games நேரடியாக browser-லேயே இயங்கும்; Python தேவையில்லை. ஒரு optional local server தேவைப்பட்டால் மட்டும் Python பயன்படும்.',
      steps: [
        'Start building your game with index.html, style.css, and script.js.',
        'Open index.html in Chrome or Edge to test your game.'
      ],
      commands: [],
      expectedOutput: 'Your game runs in the browser without installing Python.',
      commonMistakes: 'Spending event time installing unnecessary programming languages.',
      troubleshooting: 'Only install extra runtimes if your mentor asks you to.',
      keywords: ['python', 'need python', 'html game', 'requirements'],
      related: ['Q027', 'Q080']
    },
    {
      id: 'Q027',
      category: 'software-setup',
      qEn: 'Do I need Node.js for my game?',
      qTa: 'என் game-க்கு Node.js தேவையா?',
      aEn: 'No. Plain HTML5 Canvas + CSS + JavaScript 2D games do not require Node.js or npm. They work directly in any modern browser.',
      aTa: 'இல்லை. சாதாரண HTML5 Canvas, CSS, JavaScript 2D games-க்கு Node.js அல்லது npm தேவையில்லை. அவை நேரடியாக browser-லேயே run ஆகும்.',
      steps: [
        'Keep your game lightweight using HTML, CSS, and JavaScript.',
        'Test directly by opening index.html in Chrome or Edge.'
      ],
      commands: [],
      expectedOutput: 'A fast, self-contained 2D browser game without complex build steps.',
      commonMistakes: 'Running npm install commands in a plain HTML game folder.',
      troubleshooting: 'If you prefer a framework that needs Node.js, confirm with your mentor first.',
      keywords: ['nodejs', 'node', 'npm', 'need node', 'html game'],
      related: ['Q026', 'Q080']
    },
    {
      id: 'Q028',
      category: 'software-setup',
      qEn: 'Which browser should I use for testing?',
      qTa: 'Game test செய்ய எந்த browser பயன்படுத்த வேண்டும்?',
      aEn: 'Use Google Chrome or Microsoft Edge (latest version). Both support HTML5 Canvas, modern JavaScript, audio, keyboard events, and easy Developer Tools (press F12) to spot errors.',
      aTa: 'Google Chrome அல்லது Microsoft Edge (புதிய version) பயன்படுத்துங்கள். இரண்டிலும் HTML5 Canvas, JavaScript, audio மற்றும் error பார்க்க F12 Developer Tools சிறப்பாக வேலை செய்யும்.',
      steps: [
        'Open your game’s index.html in Chrome or Edge.',
        'Press F12 → Console tab if you want to check for any JavaScript errors.'
      ],
      commands: [],
      expectedOutput: 'Smooth gameplay and clear error messages in the Console if anything goes wrong.',
      commonMistakes: 'Testing only inside a tiny preview pane instead of a real browser window.',
      troubleshooting: 'If the screen stays blank, see FAQ Q126.',
      keywords: ['browser', 'chrome', 'edge', 'firefox', 'testing browser', 'console'],
      related: ['Q080', 'Q126']
    },
    {
      id: 'Q029',
      category: 'software-setup',
      qEn: 'How do I create a new project folder?',
      qTa: 'புதிய project folder எவ்வாறு உருவாக்குவது?',
      aEn: 'Create a single dedicated folder named clearly with your Game ID and title (without special symbols), such as G0062-Desert-Rally, inside Documents or Desktop.',
      aTa: 'Documents அல்லது Desktop-க்குள் உங்கள் Game ID மற்றும் பெயருடன் (special symbols இல்லாமல்) ஒரு தனி folder உருவாக்குங்கள் (உதாரணம்: G0062-Desert-Rally).',
      steps: [
        'Open File Explorer (Windows) or Finder (macOS).',
        'Go to Documents and create a folder named e.g. G0062-Desert-Rally.',
        'Avoid putting spaces or special characters if you want cleaner terminal commands.',
        'Keep one separate folder for each allocated game.'
      ],
      commands: [],
      expectedOutput: 'An empty, cleanly named project folder ready to open in Antigravity.',
      commonMistakes: 'Putting multiple different games inside the same folder.',
      troubleshooting: 'Always check the folder path shown in Antigravity before generating files.',
      keywords: ['create folder', 'project folder', 'directory', 'new folder'],
      related: ['Q040', 'Q053', 'Q079']
    },
    {
      id: 'Q030',
      category: 'software-setup',
      qEn: 'What should I do if installation permission is denied?',
      qTa: 'Software install செய்யும்போது permission denied வந்தால் என்ன செய்வது?',
      aEn: 'On college lab PCs or restricted laptops, you may not have Administrator rights. Do not try to bypass system security—ask your lab administrator or technical coordinator to assist or switch to an already-configured PC.',
      aTa: 'கல்லூரி lab PC-ல் Administrator permission இல்லாமல் இருக்கலாம். System security-ஐ bypass செய்ய முயற்சிக்காமல் lab administrator அல்லது technical coordinator-யிடம் உதவி கேளுங்கள்.',
      steps: [
        'Take note of the exact permission message displayed.',
        'Check if the software is already installed in another Start Menu entry.',
        'Ask the lab assistant or technical coordinator to approve or install it.'
      ],
      commands: [],
      expectedOutput: 'Authorized installation or assignment to a pre-configured computer.',
      commonMistakes: 'Repeatedly clicking random system settings or downloading cracked installers.',
      troubleshooting: 'Always use official installers approved by your institution.',
      keywords: ['permission denied', 'admin rights', 'cannot install', 'blocked', 'lab pc'],
      related: ['Q006', 'Q022', 'Q024']
    }
  ]
});
