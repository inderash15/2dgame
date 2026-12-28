'use strict';

window.FAQ_DATA_PARTS = window.FAQ_DATA_PARTS || [];

window.FAQ_DATA_PARTS.push({
  categories: [
    {
      id: 'antigravity-game-errors',
      number: 13,
      icon: 'bug',
      nameEn: 'Antigravity & Game Errors',
      nameTa: 'Antigravity & Game பிழைகள்',
      descEn: 'Troubleshoot agent errors, usage limits, XLSX warnings, blank screens, controls, and assets.',
      descTa: 'Agent error, usage limit, XLSX warning, blank screen, controls மற்றும் assets தீர்வுகள்.'
    },
    {
      id: 'teamwork-rules',
      number: 14,
      icon: 'users',
      nameEn: 'Teamwork, Event Rules & Responsibilities',
      nameTa: 'அணிப் பணி, விதிகள் & பொறுப்புகள்',
      descEn: 'Divide tasks fairly, collaborate safely on GitHub, use licensed assets, and follow official rules.',
      descTa: 'அணிப் பணி பிரிப்பு, GitHub collaboration, licensed assets மற்றும் அதிகாரப்பூர்வ விதிகள்.'
    },
    {
      id: 'submission-evaluation',
      number: 15,
      icon: 'award',
      nameEn: 'Final Submission & Evaluation',
      nameTa: 'இறுதி Submission & மதிப்பீடு',
      descEn: 'Test everything, submit your repository link, prepare for judges, and sign out safely.',
      descTa: 'முழு testing, repository submit செய்வது, judges விளக்கம் மற்றும் பாதுகாப்பாக வெளியேறுவது.'
    }
  ],
  items: [
    // ================= CATEGORY 13: ANTIGRAVITY & GAME ERRORS (Q121–Q130) =================
    {
      id: 'Q121',
      category: 'antigravity-game-errors',
      qEn: 'How do I fix "Agent execution terminated due to error"?',
      qTa: '"Agent execution terminated due to error" வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'This message can happen for several reasons—temporary internet drop, AI service interruption, expired account sign-in, or an overly large/complex prompt. Check each cause calmly before retrying.',
      aTa: 'இது internet துண்டிப்பு, AI service தற்காலிகப் பிரச்சனை, account sign-in expire ஆனது, அல்லது மிகப் பெரிய prompt ஆகிய பல காரணங்களால் வரலாம். ஒன்றொன்றாகச் சரிபாருங்கள்.',
      steps: [
        'Check your Wi-Fi / internet connection by loading a regular webpage.',
        'Confirm you are still signed in to your Google account inside Antigravity.',
        'Check that your game project folder is still open and valid.',
        'Wait 15–30 seconds and retry your current step (or break a long request into smaller steps).',
        'If it repeats across multiple tries, ask your technical coordinator.'
      ],
      commands: [],
      expectedOutput: 'The AI Agent completes your step without terminating.',
      commonMistakes: 'Immediately clicking retry 10 times during a brief network hiccup.',
      troubleshooting: 'Always keep your previous working phase committed in Git so nothing is ever lost.',
      keywords: ['agent error', 'agent execution terminated', 'terminated due to error', 'ai error'],
      related: ['Q122', 'Q123', 'Q130']
    },
    {
      id: 'Q122',
      category: 'antigravity-game-errors',
      qEn: 'What should I do if Antigravity stops responding?',
      qTa: 'Antigravity freeze ஆனால் அல்லது respond செய்யாவிட்டால் என்ன செய்வது?',
      aEn: 'Wait a brief moment first if a large file is being written. If it stays frozen, save any open files if possible, reload/restart Antigravity, and reopen your project folder cleanly.',
      aTa: 'பெரிய file எழுதும் போது சில வினாடிகள் காத்திருங்கள். அப்போதும் freeze ஆகியிருந்தால் files-ஐ save செய்து Antigravity-ஐ restart செய்து மீண்டும் project folder திறக்கவும்.',
      steps: [
        'Wait 20–30 seconds to confirm it is truly frozen and not just finishing a response.',
        'Close and reopen Antigravity.',
        'Reopen your exact game project folder.',
        'Run git status to check whether your files are intact before continuing.'
      ],
      commands: [
        { label: 'Check files after restart', cmd: 'git status', note: 'Shows what was saved before the freeze' }
      ],
      expectedOutput: 'Antigravity responds smoothly again with your saved files intact.',
      commonMistakes: 'Deleting the project folder when the app simply needs a restart.',
      troubleshooting: 'Check if your computer is low on memory and close unused browser tabs.',
      keywords: ['frozen', 'not responding', 'hang', 'stuck', 'antigravity stuck'],
      related: ['Q121', 'Q068', 'Q130']
    },
    {
      id: 'Q123',
      category: 'antigravity-game-errors',
      qEn: 'What should I do if my AI usage limit is reached?',
      qTa: 'AI usage limit முடிந்துவிட்டால் என்ன செய்வது?',
      aEn: 'If your selected model hits its rate or quota limit, check whether another approved model is available in the model selector, pause briefly if it is a short cooldown, and use the time to test and polish your current game in Chrome/Edge.',
      aTa: 'தேர்வு செய்த model-ல் usage limit வந்தால், dropdown-ல் வேறு available model உள்ளதா என்று பாருங்கள் அல்லது சிறிது நேரம் காத்திருங்கள். அந்த நேரத்தில் உங்கள் தற்போதைய game-ஐ browser-ல் test செய்து bugs-ஐச் சரிபாருங்கள்.',
      steps: [
        'Read the limit message carefully to see whether it is a short cooldown or a quota reset.',
        'Check if another available model can be selected in Antigravity.',
        'Commit and push your latest working game state so progress is safe.',
        'Inform your faculty mentor if the limit blocks your team.'
      ],
      commands: [],
      expectedOutput: 'Continued productive progress without losing any work.',
      commonMistakes: 'Sending duplicate prompts over and over, which burns quota faster.',
      troubleshooting: 'Focus on testing Level 1/2, documentation (README.md), and Git commits while waiting.',
      keywords: ['usage limit', 'quota', 'rate limit', 'limit reached'],
      related: ['Q056', 'Q121']
    },
    {
      id: 'Q124',
      category: 'antigravity-game-errors',
      qEn: 'Why does Antigravity show a binary file warning?',
      qTa: 'Antigravity ஏன் "binary file" warning காட்டுகிறது?',
      aEn: 'Files such as .xlsx (Excel spreadsheets), .pdf, .png, .mp3, and .zip are binary files—not plain text code. Text editors and AI code views cannot display them meaningfully as text. Open .xlsx files in Excel, LibreOffice Calc, or Google Sheets instead.',
      aTa: '.xlsx (Excel), .pdf, .png, .mp3, .zip போன்றவை binary files; சாதாரண text code அல்ல. எனவே code editor அவற்றை text-ஆகத் திறக்க warning காட்டும். XLSX files-ஐ Excel, LibreOffice Calc அல்லது Google Sheets-ல் திறக்க வேண்டும்.',
      steps: [
        'Do not try to edit binary files (.xlsx, .png, .mp3) inside a text editor.',
        'Use spreadsheet software (Excel / Google Sheets / LibreOffice) for .xlsx files.',
        'Read your game prompts directly from the GameHub Development Prompts tab.'
      ],
      commands: [],
      expectedOutput: 'Binary files remain uncorrupted and open cleanly in the right viewer.',
      commonMistakes: 'Trying to open GameHub Excel sheets as plain text and thinking the file is broken.',
      troubleshooting: 'Only open HTML, CSS, JS, JSON, and MD files inside the code editor.',
      keywords: ['binary file', 'xlsx warning', 'cannot display', 'excel'],
      related: ['Q062', 'Q079']
    },
    {
      id: 'Q125',
      category: 'antigravity-game-errors',
      qEn: 'What should I do if AI generates incorrect code?',
      qTa: 'AI தவறான code உருவாக்கினால் என்ன செய்வது?',
      aEn: 'Do not panic or delete everything. Copy the exact browser Console error message (if any), tell the AI clearly what went wrong versus what you expected, and ask it to fix ONLY that issue without changing working features.',
      aTa: 'பயப்பட வேண்டாம். Browser Console-ல் உள்ள exact error message மற்றும் என்ன தவறாக நடந்தது என்பதைத் தெளிவாகச் சொல்லி, வேலை செய்யும் features-ஐ மாற்றாமல் அந்தப் பிழையை மட்டும் சரிசெய்ய AI-யிடம் கேளுங்கள்.',
      steps: [
        'Open your game in Chrome/Edge and press F12 → Console.',
        'Note the exact error message and filename/line number.',
        'Ask Antigravity to fix that specific error while keeping your existing Level 1 / Level 2 gameplay.',
        'Save and re-test thoroughly before committing.'
      ],
      commands: [
        { label: 'Review changes before committing', cmd: 'git diff', note: 'Inspect what lines changed since your last working commit' }
      ],
      expectedOutput: 'The specific bug is fixed without breaking the rest of the game.',
      commonMistakes: 'Saying only "it doesn’t work" without describing what actually happened.',
      troubleshooting: 'If multiple edits went badly, see FAQ Q130 to recover your previous working state safely.',
      keywords: ['incorrect code', 'bug', 'ai wrong', 'broken code', 'fix bug'],
      related: ['Q059', 'Q070', 'Q126', 'Q130']
    },
    {
      id: 'Q126',
      category: 'antigravity-game-errors',
      qEn: 'Why is my game showing a blank or black screen?',
      qTa: 'என்னுடைய game ஏன் blank அல்லது black screen காட்டுகிறது?',
      aEn: 'A blank or black screen is usually caused by a JavaScript syntax error, a wrong <script> or <link> filename in index.html, missing Canvas dimensions, or an unreviewed edit that stopped the game loop.',
      aTa: 'Blank/black screen பெரும்பாலும் JavaScript syntax error, index.html-ல் தவறான filename (<script>/<link>), Canvas size இல்லாதது, அல்லது game loop நின்றுவிட்டதால் வரும்.',
      steps: [
        'Open index.html in Chrome or Edge.',
        'Press F12 → click the "Console" tab and read any red error message.',
        'Verify index.html links to the exact filenames (style.css, script.js).',
        'Verify all files are saved in Antigravity (File → Save All).',
        'Ask Antigravity to fix the exact Console error and refresh with Ctrl+Shift+R.'
      ],
      commands: [],
      expectedOutput: 'Your game canvas, title, and controls render clearly with zero red Console errors.',
      commonMistakes: 'Forgetting to press F12 Console and guessing blindly why the screen is blank.',
      troubleshooting: 'Check that your <canvas> element ID in index.html matches getElementById(...) in script.js.',
      keywords: ['blank screen', 'black screen', 'white screen', 'not showing', 'game run agala'],
      related: ['Q028', 'Q078', 'Q125']
    },
    {
      id: 'Q127',
      category: 'antigravity-game-errors',
      qEn: 'Why is my character not moving?',
      qTa: 'என்னுடைய character ஏன் நகரவில்லை (not moving)?',
      aEn: 'Common reasons include a JavaScript error halting the game loop, the game still being in the "menu" or "paused" state, mismatched key names (e.g., ArrowRight vs arrowright), or the game Canvas not having focus.',
      aTa: 'JavaScript error-ஆல் game loop நின்றது, game இன்னும் "menu/paused" நிலையில் இருப்பது, தவறான key names, அல்லது Start button அழுத்தாததால் character நகராமல் இருக்கலாம்.',
      steps: [
        'Click the Start button (or click inside the Canvas once) so gameplay begins.',
        'Try both Arrow keys and WASD.',
        'Press F12 → Console to check for any red errors.',
        'Tell Antigravity which keys fail to move the player and ask it to inspect the input handler and game loop.'
      ],
      commands: [],
      expectedOutput: 'Smooth, responsive character movement matching your key presses.',
      commonMistakes: 'Testing keyboard controls while still on the Title/Start overlay.',
      troubleshooting: 'Ensure keydown and keyup listeners match the exact key strings.',
      keywords: ['character not moving', 'controls not working', 'keys not working', 'stuck player'],
      related: ['Q085', 'Q126']
    },
    {
      id: 'Q128',
      category: 'antigravity-game-errors',
      qEn: 'Why are images or sounds not loading?',
      qTa: 'Images அல்லது sounds ஏன் load ஆகவில்லை?',
      aEn: 'Check file paths first! Case-sensitive filenames (Player.png vs player.png), missing assets/ folder paths, or unpushed assets files commonly cause broken media. Note also that browsers require a user click before playing audio.',
      aTa: 'File path மற்றும் capitalization (Player.png vs player.png) சரியாக உள்ளதா என்று சரிபாருங்கள். Audio play ஆக browser-ல் முதலில் ஒரு user click (எ.கா. Start button) தேவை.',
      steps: [
        'Confirm the file actually exists inside assets/images/ or assets/audio/.',
        'Check exact spelling and uppercase/lowercase letters in script.js/index.html.',
        'Open F12 → Console (or Network tab) to spot 404 "Not Found" file paths.',
        'Click inside the game once before expecting sound effects to play.'
      ],
      commands: [
        { label: 'Ensure assets are committed', cmd: 'git status', note: 'Verify images/audio are staged and pushed' }
      ],
      expectedOutput: 'All sprites, backgrounds, and sound cues load without 404 errors.',
      commonMistakes: 'Using C:\\Users\\... absolute paths or forgetting to git add assets/.',
      troubleshooting: 'Provide simple fallback shapes or synthesized Web Audio cues if an external asset fails.',
      keywords: ['images not loading', 'sound not working', 'audio', '404', 'missing asset'],
      related: ['Q079', 'Q104']
    },
    {
      id: 'Q129',
      category: 'antigravity-game-errors',
      qEn: 'Why is my game lagging or freezing?',
      qTa: 'என்னுடைய game ஏன் lag அல்லது slow ஆக இயங்குகிறது?',
      aEn: 'Lag usually happens when too many objects/particles pile up without being removed, when multiple game loops run simultaneously after Restart, or when huge unoptimized images are redrawn constantly.',
      aTa: 'பழைய objects/particles நீக்கப்படாமல் சேர்வது, Restart செய்த பின் ஒன்றுக்கு மேற்பட்ட game loops ஓடுவது, அல்லது மிகப் பெரிய images காரணமாக game lag ஆகலாம்.',
      steps: [
        'Close extra heavy browser tabs and test again.',
        'Test clicking Restart several times—if speed increases or lags more, a duplicate game loop is running.',
        'Ask Antigravity to remove off-screen obstacles/particles and ensure only ONE requestAnimationFrame loop runs.'
      ],
      commands: [],
      expectedOutput: 'Smooth, consistent frame rate on regular laptop and lab PCs.',
      commonMistakes: 'Never removing bullets, obstacles, or particles after they leave the screen.',
      troubleshooting: 'Avoid creating new timers inside the draw/update loop.',
      keywords: ['lagging', 'slow', 'freezing', 'fps', 'performance'],
      related: ['Q089', 'Q125']
    },
    {
      id: 'Q130',
      category: 'antigravity-game-errors',
      qEn: 'How do I fix an error without losing previous progress?',
      qTa: 'முந்தைய progress-ஐ இழக்காமல் ஒரு error-ஐ எவ்வாறு சரி செய்வது?',
      aEn: 'Because you committed working phases in Git, your previous working code is safe! Check git status and git diff to see what broke, and fix only the specific lines—never delete your project folder or Git history.',
      aTa: 'நீங்கள் முந்தைய வேலை செய்யும் கட்டங்களை Git-ல் commit செய்திருப்பதால் உங்கள் code பாதுகாப்பாக உள்ளது! git status மற்றும் git diff பார்த்து தவறான மாற்றத்தை மட்டும் சரிசெய்யுங்கள்; folder-ஐ delete செய்ய வேண்டாம்.',
      steps: [
        'Run git status and git diff to see exactly what changed since your last working commit.',
        'Ask Antigravity to fix ONLY the broken feature using the exact Console error.',
        'If needed, ask your mentor before reverting any uncommitted file changes.',
        'Keep your existing .git folder untouched!'
      ],
      commands: [
        { label: 'Inspect recent changes safely', cmd: 'git status\ngit diff', note: 'Shows what changed since your last good commit' }
      ],
      expectedOutput: 'Your error is resolved while all earlier working features stay intact.',
      commonMistakes: 'Deleting the whole project folder and starting over from scratch.',
      troubleshooting: 'Frequent verified commits after each phase are your best safety net.',
      keywords: ['without losing progress', 'recover', 'undo', 'git diff', 'safe fix'],
      related: ['Q069', 'Q107', 'Q125']
    },

    // ================= CATEGORY 14: TEAMWORK, RULES & RESPONSIBILITIES (Q131–Q140) =================
    {
      id: 'Q131',
      category: 'teamwork-rules',
      qEn: 'How should we divide work among team members?',
      qTa: 'அணியினரிடையே வேலைகளை எவ்வாறு பிரித்துக்கொள்ள வேண்டும்?',
      aEn: 'Assign each team member clear responsibility—for example, one game or one well-defined phase/role (development, playtesting, README/assets, Git tracking)—so everyone contributes meaningfully without duplicating or colliding on the same file.',
      aTa: 'ஒவ்வொருவருக்கும் தெளிவான பொறுப்பைப் பிரித்துக் கொடுங்கள் (எ.கா. தனித்தனி allocated games, அல்லது coding, testing, assets/README, Git tracking) இதனால் ஒரே file-ல் மோதல் வராது.',
      steps: [
        'List all allocated games for your team inside Team Workspace.',
        'Assign clear owners using the Task Board tab.',
        'Have one member playtest each game thoroughly before final submission.'
      ],
      commands: [],
      expectedOutput: 'Balanced teamwork where every member knows their exact next task.',
      commonMistakes: 'Two teammates editing the exact same script.js file at the same time on different PCs.',
      troubleshooting: 'Check with your team leader or faculty mentor if roles need adjusting.',
      keywords: ['divide work', 'teamwork', 'roles', 'task board', 'split work'],
      related: ['Q009', 'Q132', 'Q133', 'Q134']
    },
    {
      id: 'Q132',
      category: 'teamwork-rules',
      qEn: 'Can multiple team members work on the same game?',
      qTa: 'பல team members ஒரே game-ல் இணைந்து வேலை செய்யலாமா?',
      aEn: 'Yes, when you coordinate clearly! Use GitHub Collaborators, pull latest changes before editing, work on separate tasks or files where possible, and communicate before pushing.',
      aTa: 'ஆம், தெளிவான ஒருங்கிணைப்புடன் வேலை செய்யலாம். GitHub Collaborators பயன்படுத்தி, edit செய்யும் முன் latest changes pull செய்து, communication உடன் push செய்யுங்கள்.',
      steps: [
        'Add teammates as GitHub Collaborators (Q135).',
        'Before editing, always pull the latest commits.',
        'Communicate who is currently editing script.js or index.html.',
        'Commit and push verified updates cleanly.'
      ],
      commands: [
        { label: 'Get teammate updates before editing', cmd: 'git pull origin main', note: 'Run before starting new edits' }
      ],
      expectedOutput: 'Smooth team collaboration with zero overwritten work.',
      commonMistakes: 'Editing offline without pulling first and creating avoidable merge conflicts.',
      troubleshooting: 'For team-specific contribution rules, check with your assigned faculty mentor.',
      keywords: ['multiple members', 'same game', 'collaborate', 'pair'],
      related: ['Q131', 'Q134', 'Q135']
    },
    {
      id: 'Q133',
      category: 'teamwork-rules',
      qEn: 'Can we develop different allocated games simultaneously?',
      qTa: 'வெவ்வேறு allocated games-ஐ ஒரே நேரத்தில் உருவாக்கலாமா?',
      aEn: 'Yes—because every allocated game uses its own separate project folder and its own separate GitHub repository, teammates can safely work on different games in parallel.',
      aTa: 'ஆம். ஒவ்வொரு allocated game-க்கும் தனி project folder மற்றும் தனி GitHub repository இருப்பதால், வெவ்வேறு அணியினர் ஒரே நேரத்தில் பாதுகாப்பாக வேலை செய்யலாம்.',
      steps: [
        'Confirm each teammate has a distinct allocated Game ID.',
        'Verify each game uses its own folder and matching GitHub repository.',
        'Connect each repository to its exact Game ID inside GameHub.'
      ],
      commands: [],
      expectedOutput: 'Fast, conflict-free parallel progress across your team’s allocated games.',
      commonMistakes: 'Putting two different games into one repository.',
      troubleshooting: 'Always double-check the Game ID before pushing or linking on GameHub.',
      keywords: ['simultaneously', 'parallel', 'different games', 'multi game'],
      related: ['Q040', 'Q131']
    },
    {
      id: 'Q134',
      category: 'teamwork-rules',
      qEn: 'How do we avoid overwriting another member\'s code?',
      qTa: 'மற்ற teammate-ன் code-ஐ overwrite செய்யாமல் எவ்வாறு தவிர்ப்பது?',
      aEn: 'Always run git pull before making changes, divide work by separate games or files, communicate before pushing, and NEVER use force push.',
      aTa: 'Edit செய்யும் முன் எப்போதும் git pull run செய்யுங்கள், தனித்தனி games/files ஆகப் பிரித்துக்கொள்ளுங்கள், push செய்யும் முன் சொல்லுங்கள், எப்போதும் force push செய்யாதீர்கள்.',
      steps: [
        'Run git pull origin main before starting a work session.',
        'Check git status and git diff before committing.',
        'Push promptly after finishing and testing your change.',
        'If a conflict appears, pause and ask your faculty mentor or technical coordinator.'
      ],
      commands: [
        { label: 'Pull latest team changes safely', cmd: 'git pull origin main', note: 'Never use force push' }
      ],
      expectedOutput: 'Every teammate’s verified work stays preserved in Git history.',
      commonMistakes: 'Using git push --force to resolve a rejected push.',
      troubleshooting: 'See FAQ Q119 if your push is rejected.',
      keywords: ['overwrite', 'conflict', 'protect code', 'team git'],
      related: ['Q119', 'Q132', 'Q135']
    },
    {
      id: 'Q135',
      category: 'teamwork-rules',
      qEn: 'How do we add collaborators to a GitHub repository?',
      qTa: 'GitHub repository-ல் collaborators-ஐ எவ்வாறு சேர்ப்பது?',
      aEn: 'The repository owner opens the repo on GitHub → Settings → Collaborators → Add people, searches the teammate’s GitHub username, sends the invite, and the teammate accepts it from their email or GitHub notifications.',
      aTa: 'Repository owner GitHub-ல் repo → Settings → Collaborators → Add people சென்று teammate-ன் GitHub username-ஐச் சேர்க்க வேண்டும். Teammate email அல்லது notification மூலம் invite-ஐ accept செய்ய வேண்டும்.',
      steps: [
        'Open your repository on https://github.com/.',
        'Click Settings → Collaborators (left sidebar).',
        'Click "Add people" and enter your teammate’s exact GitHub username.',
        'Ask your teammate to accept the invitation.'
      ],
      commands: [],
      expectedOutput: 'Teammate can push directly using their OWN GitHub account (no password sharing!).',
      commonMistakes: 'Sharing your GitHub password instead of adding collaborators.',
      troubleshooting: 'If a teammate still sees Permission denied (Q115), check that they accepted the invite.',
      keywords: ['collaborators', 'add teammate', 'github invite', 'team access'],
      related: ['Q115', 'Q132', 'Q134']
    },
    {
      id: 'Q136',
      category: 'teamwork-rules',
      qEn: 'Can we use external images and sound effects?',
      qTa: 'வெளிப்புற images மற்றும் sound effects பயன்படுத்தலாமா?',
      aEn: 'If you use external assets, only use original assets you created or appropriately licensed free/open assets (and credit the source in README.md). For event-specific asset rules, confirm with your assigned faculty mentor or coordinator.',
      aTa: 'வெளிப்புற assets பயன்படுத்தினால், நீங்கள் உருவாக்கியவை அல்லது முறையான license கொண்ட இலவச assets மட்டுமே பயன்படுத்துங்கள் (README.md-ல் credit குறிப்பிடுங்கள்). நிகழ்வு விதிகளுக்கு உங்கள் Faculty Mentor-யிடம் உறுதி செய்யுங்கள்.',
      steps: [
        'Prefer simple Canvas shapes, original art, or clearly licensed free assets.',
        'Store any added images/sounds inside assets/images/ and assets/audio/.',
        'List any external asset credits clearly in README.md.'
      ],
      commands: [],
      expectedOutput: 'Original, properly licensed visuals and audio with zero copyright issues.',
      commonMistakes: 'Using copyrighted logos, characters, or hotlinking random URLs from the internet.',
      troubleshooting: 'When in doubt, draw clean custom 2D graphics directly on HTML5 Canvas.',
      keywords: ['external images', 'sound effects', 'copyright', 'license', 'assets'],
      related: ['Q079', 'Q128']
    },
    {
      id: 'Q137',
      category: 'teamwork-rules',
      qEn: 'Can we use an existing game project?',
      qTa: 'ஏற்கனவே உருவாக்கிய old game project-ஐப் பயன்படுத்தலாமா?',
      aEn: 'No—you are expected to build original work during the event for your allocated Game ID using the assigned development sequence. For any exception or policy question, speak directly with the event coordinator or assigned faculty mentor.',
      aTa: 'இல்லை. நிகழ்வின் போது உங்கள் allocated Game ID-க்கான original game-ஐ நீங்களே புதிதாக உருவாக்க வேண்டும். சிறப்பு விதிகள் பற்றி சந்தேகம் இருந்தால் event coordinator-யிடம் கேளுங்கள்.',
      steps: [
        'Start cleanly in a new project folder for your allocated Game ID.',
        'Build and commit each phase honestly during the event.'
      ],
      commands: [],
      expectedOutput: 'Authentic, original work clearly traceable in your Git commit history.',
      commonMistakes: 'Submitting unrelated pre-built templates downloaded from the internet.',
      troubleshooting: 'Contact your faculty mentor if you are unsure what starter assets are allowed.',
      keywords: ['existing project', 'old game', 'template', 'original work'],
      related: ['Q001', 'Q070', 'Q138']
    },
    {
      id: 'Q138',
      category: 'teamwork-rules',
      qEn: 'Can we change our allocated game concept?',
      qTa: 'எனக்கு ஒதுக்கப்பட்ட game concept-ஐ மாற்றலாமா?',
      aEn: 'Build the exact game concept allocated to your Team ID and Game ID. If you believe there is a genuine error with your allocation, contact your assigned faculty mentor or event coordinator—do not change concepts on your own.',
      aTa: 'உங்கள் Team ID மற்றும் Game ID-க்கு ஒதுக்கப்பட்ட exact game concept-ஐயே உருவாக்க வேண்டும். Allocation-ல் தவறு இருப்பதாக நினைத்தால் Faculty Mentor அல்லது event coordinator-யிடம் கேளுங்கள்.',
      steps: [
        'Verify your allocated game details inside GameHub.',
        'Keep the assigned title, core mechanic, and objective intact across Level 1 and Level 2.'
      ],
      commands: [],
      expectedOutput: 'Your submitted game matches your officially assigned Game ID.',
      commonMistakes: 'Switching to a completely unrelated genre without coordinator approval.',
      troubleshooting: 'Ask your coordinator before making any major concept change.',
      keywords: ['change game', 'swap game', 'different concept', 'allocation rule'],
      related: ['Q016', 'Q018', 'Q070']
    },
    {
      id: 'Q139',
      category: 'teamwork-rules',
      qEn: 'Can we refer to handwritten short notes?',
      qTa: 'கையால் எழுதிய short notes பயன்படுத்தலாமா?',
      aEn: 'Policies about reference materials or handwritten notes are set by the event organizers and invigilators. Confirm directly with your assigned faculty mentor or room coordinator at the venue.',
      aTa: 'கையால் எழுதிய notes அல்லது reference materials பயன்படுத்துவதற்கான விதிகள் நிகழ்வு ஏற்பாட்டாளர்கள் மற்றும் invigilators-ஆல் தீர்மானிக்கப்படும். உங்கள் room coordinator அல்லது Faculty Mentor-யிடம் கேட்டு உறுதி செய்யுங்கள்.',
      steps: [
        'Ask your assigned faculty mentor or room coordinator before relying on external notes.',
        'You can always use this built-in GameHub FAQ & Help Center anytime.'
      ],
      commands: [],
      expectedOutput: 'You follow the officially confirmed rules for your session.',
      commonMistakes: 'Assuming unconfirmed rules without checking with your room coordinator.',
      troubleshooting: 'Keep all questions focused on official event guidelines.',
      keywords: ['notes', 'handwritten notes', 'rules', 'reference'],
      related: ['Q010', 'Q065']
    },
    {
      id: 'Q140',
      category: 'teamwork-rules',
      qEn: 'What should we do if a team member is absent?',
      qTa: 'ஒரு team member வரவில்லை என்றால் (absent) என்ன செய்வது?',
      aEn: 'Inform your assigned faculty mentor or event coordinator immediately so they can note attendance and advise on how your remaining team members should proceed with the allocated games.',
      aTa: 'உடனடியாக உங்கள் Faculty Mentor அல்லது event coordinator-க்குத் தெரிவியுங்கள். மீதமுள்ள அணியினர் எவ்வாறு allocated games-ஐத் தொடர்வது என அவர்கள் வழிகாட்டுவார்கள்.',
      steps: [
        'Report the absence to your faculty mentor early.',
        'Reassign urgent tasks cleanly inside your Team Workspace Task Board.',
        'Keep the repository access safe using Collaborators instead of sharing passwords.'
      ],
      commands: [],
      expectedOutput: 'Recorded attendance and clear plan for the remaining team members.',
      commonMistakes: 'Waiting until final submission time to report a missing teammate.',
      troubleshooting: 'Never guess attendance or penalty policies—always confirm with the coordinator.',
      keywords: ['absent', 'missing member', 'teammate absent', 'attendance'],
      related: ['Q009', 'Q131', 'Q135']
    },

    // ================= CATEGORY 15: FINAL SUBMISSION & EVALUATION (Q141–Q150) =================
    {
      id: 'Q141',
      category: 'submission-evaluation',
      qEn: 'How do I know whether my game is complete?',
      qTa: 'என்னுடைய game முழுமையாக முடிந்துவிட்டதா என்று எவ்வாறு அறிவது?',
      aEn: 'Your game is ready when all 20 sequential prompt phases are completed and tested, both Level 1 and Level 2 are playable, core mechanic/objective match your Game ID, score/timer/win/lose/restart all work, and all final changes are pushed to GitHub.',
      aTa: '20 prompts-ம் முடித்து test செய்து, Level 1 மற்றும் Level 2 இரண்டும் விளையாடக் கூடியதாகவும், score/timer/win/lose/restart சரியாக வேலை செய்தும், அனைத்து final changes-ம் GitHub-க்கு push ஆகியிருந்தால் உங்கள் game தயார்.',
      steps: [
        'Review "My Development Checklist" in this Help Center.',
        'Check the 50-mark Game Evaluation Guide below.',
        'Confirm zero red errors in Chrome/Edge F12 Console.',
        'Confirm your latest commits are visible on GitHub.'
      ],
      commands: [],
      expectedOutput: 'A complete, verified, pushed 2-level game ready for evaluation.',
      commonMistakes: 'Thinking a game is complete while changes are still sitting uncommitted on your PC.',
      troubleshooting: 'Run git status to confirm "nothing to commit, working tree clean" and verify on GitHub.',
      keywords: ['complete', 'done', 'ready to submit', 'finished'],
      related: ['Q100', 'Q142', 'Q144']
    },
    {
      id: 'Q142',
      category: 'submission-evaluation',
      qEn: 'How do I test my entire game before submission?',
      qTa: 'Submission-க்கு முன் முழு game-ஐயும் எவ்வாறு test செய்வது?',
      aEn: 'Do a complete end-to-end playtest in a fresh browser window (Chrome/Edge) pretending you are a judge seeing the game for the first time.',
      aTa: 'புதிய Chrome/Edge browser window-ல் நீங்களே ஒரு judge போல முதலில் இருந்து இறுதி வரை முழுமையாக விளையாடி test செய்யுங்கள்.',
      steps: [
        'Open index.html and check F12 Console shows zero errors.',
        'Verify title, objective, and controls hint are readable on screen.',
        'Play and win Level 1 → verify transition to Level 2 and score preservation.',
        'Play and win Level 2 → verify Victory screen.',
        'Trigger Game Over / Lose → verify Retry/Restart resets cleanly with no double speed.'
      ],
      commands: [],
      expectedOutput: 'Smooth, bug-free gameplay across every state of both levels.',
      commonMistakes: 'Testing only once on Level 1 and never testing Game Over or Restart.',
      troubleshooting: 'Ask another teammate to try playing without you explaining the controls first.',
      keywords: ['final test', 'full test', 'playtest', 'before submission'],
      related: ['Q100', 'Q141', 'Q148']
    },
    {
      id: 'Q143',
      category: 'submission-evaluation',
      qEn: 'How do I find my GitHub repository link?',
      qTa: 'என்னுடைய GitHub repository link-ஐ எங்கே பார்ப்பது?',
      aEn: 'Open your repository on https://github.com/ and read the browser address bar—it looks like https://github.com/USERNAME/REPOSITORY.',
      aTa: 'https://github.com/-ல் உங்கள் repository பக்கத்தைத் திறந்து browser address bar-ல் உள்ள link-ஐப் பாருங்கள் (எ.கா. https://github.com/USERNAME/REPOSITORY).',
      steps: [
        'Sign in to GitHub and open your game’s repository.',
        'Confirm the files (index.html, style.css, script.js) are visible on branch main.',
        'Use that exact URL (without /blob/main/index.html at the end) as your repository link.'
      ],
      commands: [
        { label: 'Or read the URL from terminal', cmd: 'git remote -v', note: 'Displays the exact repository URL' }
      ],
      expectedOutput: 'The clean root URL of your GitHub repository.',
      commonMistakes: 'Submitting your GitHub profile URL (github.com/USERNAME) instead of the repository URL.',
      troubleshooting: 'Double-check you selected the matching Game ID’s repository.',
      keywords: ['repo link', 'github url', 'repository link', 'find link'],
      related: ['Q144', 'Q050']
    },
    {
      id: 'Q144',
      category: 'submission-evaluation',
      qEn: 'How do I submit my repository link in GameHub?',
      qTa: 'என்னுடைய repository link-ஐ GameHub-ல் எவ்வாறு submit செய்வது?',
      aEn: 'Log in to your Team Workspace, open the "Submissions" tab in the left sidebar, fill in the required project title/description, verify the linked GitHub repository details (and any optional files/demo link requested), and submit.',
      aTa: 'Team Workspace-ல் login செய்து, இடது menu-வில் "Submissions" tab திறந்து, Project title, description மற்றும் சரியான GitHub repository விவரங்களை உறுதி செய்து submit செய்யுங்கள்.',
      steps: [
        'Ensure your final commits are pushed and visible on GitHub.',
        'Open GameHub → Workspace Login → Team Workspace.',
        'Open the "Submissions" tab in the left sidebar.',
        'Fill in required fields accurately and attach any requested files/screenshots.',
        'Click Submit and wait for the confirmation message.'
      ],
      commands: [],
      expectedOutput: 'Submission status updates to "Submitted" with timestamp.',
      commonMistakes: 'Closing the browser tab before seeing the submission confirmation.',
      troubleshooting: 'If submission fails, see FAQ Q147.',
      keywords: ['submit', 'submission', 'submit repo', 'submission problem', 'how to submit'],
      related: ['Q143', 'Q146', 'Q147']
    },
    {
      id: 'Q145',
      category: 'submission-evaluation',
      qEn: 'Should I deploy my game before submission?',
      qTa: 'Submission-க்கு முன் game-ஐ deploy செய்ய வேண்டுமா?',
      aEn: 'Deployment (such as GitHub Pages) is optional unless your faculty mentor or official event instruction specifically requests a live demo URL. Your primary requirement is a working, pushed GitHub repository verified in GameHub.',
      aTa: 'Faculty Mentor அல்லது event அறிவிப்பில் live demo link கேட்டால் மட்டுமே deployment (எ.கா. GitHub Pages) தேவை. உங்கள் முக்கியத் தேவை வேலை செய்யும் GitHub repository-ஐ GameHub-ல் submit செய்வதுதான்.',
      steps: [
        'Confirm your GitHub repository contains index.html, style.css, script.js, and assets/.',
        'Check with your faculty mentor if a live demo URL is required for your department.'
      ],
      commands: [],
      expectedOutput: 'Submission matches the official requirements cleanly.',
      commonMistakes: 'Wasting final minutes troubleshooting optional hosting instead of verifying GitHub commits.',
      troubleshooting: 'Always finish your final git push and GameHub submission first.',
      keywords: ['deploy', 'github pages', 'live link', 'demo url'],
      related: ['Q144', 'Q146']
    },
    {
      id: 'Q146',
      category: 'submission-evaluation',
      qEn: 'How do I check my submission status?',
      qTa: 'என்னுடைய submission status-ஐ எவ்வாறு சரிபார்ப்பது?',
      aEn: 'Open Team Workspace → Submissions tab to view your latest submission version, status badge (Draft / Submitted / Under Review / Revision Required / Approved), and any faculty feedback.',
      aTa: 'Team Workspace → Submissions tab-ல் உங்கள் submission version, status badge (Draft / Submitted / Under Review / Approved) மற்றும் faculty feedback அனைத்தையும் பார்க்கலாம்.',
      steps: [
        'Log in to Team Workspace.',
        'Click "Submissions" in the left sidebar.',
        'Verify the status says "Submitted" (not "Draft").',
        'Refresh once to confirm it persisted cleanly.'
      ],
      commands: [],
      expectedOutput: 'Submission record shows Submitted with the correct repository link.',
      commonMistakes: 'Saving a Draft and forgetting to click the final Submit button.',
      troubleshooting: 'Check the "Faculty Feedback" or "Evaluation Results" tab for reviewer comments later.',
      keywords: ['submission status', 'check submission', 'submitted', 'draft'],
      related: ['Q144', 'Q147']
    },
    {
      id: 'Q147',
      category: 'submission-evaluation',
      qEn: 'What should I do if submission fails?',
      qTa: 'Submission fail ஆனால் என்ன செய்வது?',
      aEn: 'Check your internet connection, confirm all required fields are filled and any uploaded files meet size/format limits, verify your session has not expired, and try again once. If it still fails, note the exact error message and call your faculty mentor or technical coordinator immediately.',
      aTa: 'Internet connection, required fields, file size/format மற்றும் login session ஆகியவற்றைச் சரிபார்த்து ஒருமுறை retry செய்யுங்கள். அப்போதும் fail ஆனால் exact error message உடன் உடனே Faculty Mentor அல்லது technical coordinator-ஐ அணுகுங்கள்.',
      steps: [
        'Read the exact error toast or message displayed on screen.',
        'Confirm required fields (Title, Description, Repository link) are filled.',
        'Check file sizes if uploading ZIP/PDF/screenshots.',
        'Refresh or sign in again if your session expired.',
        'Report the exact error to your coordinator before the deadline.'
      ],
      commands: [],
      expectedOutput: 'Clear error resolved and submission confirmed as Submitted.',
      commonMistakes: 'Leaving the venue assuming submission worked when an error banner appeared.',
      troubleshooting: 'Never retry silently for 20 minutes—ask a coordinator early.',
      keywords: ['submission fail', 'submission problem', 'cannot submit', 'upload error'],
      related: ['Q144', 'Q146', 'Q020']
    },
    {
      id: 'Q148',
      category: 'submission-evaluation',
      qEn: 'What will the evaluators check?',
      qTa: 'Evaluators (நடுவர்கள்) எவற்றைச் சரிபார்ப்பார்கள்?',
      aEn: 'Evaluators review your game using the supplied 50-mark rubric:\n1. Core Mechanic & Objective (10 marks)\n2. Level 1 & Level 2 Gameplay (10 marks)\n3. Score or Timer, Restart, Win & Lose (10 marks)\n4. Graphics, Controls & Collision (10 marks)\n5. AI Usage & Team Explanation (10 marks)\nSee the full Game Evaluation Guide below for beginner-friendly testing examples.',
      aTa: 'Evaluators 50-mark rubric அடிப்படையில் மதிப்பிடுவார்கள்:\n1. Core Mechanic & Objective (10)\n2. Level 1 & Level 2 Gameplay (10)\n3. Score/Timer, Restart, Win & Lose (10)\n4. Graphics, Controls & Collision (10)\n5. AI Usage & Team Explanation (10).',
      steps: [
        'Scroll to the "Game Evaluation Guide (50 Marks)" section in this Help Center.',
        'Test every single criterion yourself before calling the evaluator.',
        'Verify your GitHub commit history clearly reflects your development.'
      ],
      commands: [],
      expectedOutput: 'Strong readiness across all five 10-mark rubric categories.',
      commonMistakes: 'Focusing only on visuals while leaving Level 2, Restart, or Win/Lose broken.',
      troubleshooting: 'Read the self-evaluation checklist inside the Game Evaluation Guide.',
      keywords: ['evaluators', 'rubric', 'marks', '50 marks', 'judging', 'criteria'],
      related: ['Q141', 'Q149']
    },
    {
      id: 'Q149',
      category: 'submission-evaluation',
      qEn: 'How should I explain my game to the judges?',
      qTa: 'Judges (நடுவர்களிடம்) என் game-ஐ எவ்வாறு விளக்க வேண்டும்?',
      aEn: 'Keep your explanation simple, honest, and 1–2 minutes long: state your Team ID & Game ID, explain the core mechanic and objective, demonstrate Level 1 → Level 2, show win/lose/restart, and honestly explain how you used Antigravity prompts and GitHub commits.',
      aTa: '1–2 நிமிடங்களில் எளிமையாகவும் நேர்மையாகவும் விளக்குங்கள்: Team ID & Game ID, core mechanic & objective, Level 1 → Level 2 demo, win/lose/restart, மற்றும் Antigravity prompts / GitHub commits எவ்வாறு பயன்படுத்தினீர்கள் என்று சொல்லுங்கள்.',
      steps: [
        'Introduce your Team ID, Game ID, and Game Title.',
        'Explain the player’s goal in one sentence.',
        'Show controls and play briefly through Level 1 and Level 2.',
        'Show score/timer, Game Over, and Restart working.',
        'Explain honestly what prompts and fixes your team made.'
      ],
      commands: [],
      expectedOutput: 'A confident, clear demonstration that earns strong explanation marks.',
      commonMistakes: 'Claiming you memorized every line of AI-generated code instead of explaining what it actually does.',
      troubleshooting: 'Practice a 60-second demo once with your teammate before judges arrive.',
      keywords: ['explain game', 'judges', 'demo', 'presentation', 'viva'],
      related: ['Q148', 'Q082', 'Q083']
    },
    {
      id: 'Q150',
      category: 'submission-evaluation',
      qEn: 'What should I do before leaving the event venue?',
      qTa: 'நிகழ்வு இடத்தை விட்டு கிளம்பும் முன் என்ன செய்ய வேண்டும்?',
      aEn: 'Do a quick 5-point wrap-up: verify your final Git push on GitHub, verify Submission status in GameHub, confirm your team’s attendance if required, sign out of ALL accounts on shared lab computers, and take all personal belongings (laptop, charger, ID card).',
      aTa: 'கிளம்பும் முன் 5 சரிபார்ப்புகள்: (1) GitHub-ல் final push உள்ளதா, (2) GameHub submission status "Submitted" ஆக உள்ளதா, (3) attendance உறுதி, (4) shared lab PC-ல் அனைத்து கணக்குகளிலிருந்தும் Sign Out, (5) laptop/charger/ID card அனைத்தையும் எடுத்துக்கொள்ளுங்கள்.',
      steps: [
        'Refresh GitHub and confirm your latest commit and files are online.',
        'Refresh GameHub → Submissions and confirm status is "Submitted".',
        'Sign out of GameHub, GitHub, Google/Gmail, and Antigravity (especially on shared lab PCs!).',
        'Check your desk for chargers, phones, pens, and ID cards.'
      ],
      commands: [],
      expectedOutput: 'Your project is safely submitted online and your accounts stay secure.',
      commonMistakes: 'Forgetting to sign out of Gmail/GitHub on a shared laboratory computer.',
      troubleshooting: 'Thank your mentor and confirm with the coordinator if your room has a final sign-out sheet.',
      keywords: ['before leaving', 'sign out', 'logout', 'wrap up', 'finish event'],
      related: ['Q006', 'Q047', 'Q146']
    }
  ]
});
