'use strict';

window.FAQ_DATA_PARTS = window.FAQ_DATA_PARTS || [];

window.FAQ_DATA_PARTS.push({
  categories: [
    {
      id: 'prompts-ai',
      number: 7,
      icon: 'message-square-code',
      nameEn: 'Development Prompts & AI Usage',
      nameTa: 'Development Prompts & AI பயன்பாடு',
      descEn: 'Understand the 20 sequential prompts, Level 1 & Level 2 order, and manual typing guidelines.',
      descTa: '20 வரிசையான prompts, Level 1/2 வரிசை மற்றும் manual typing வழிகாட்டுதல்கள்.'
    },
    {
      id: 'web-basics',
      number: 8,
      icon: 'code-2',
      nameEn: 'HTML, CSS & JavaScript Basics',
      nameTa: 'HTML, CSS & JavaScript அடிப்படைகள்',
      descEn: 'Learn what index.html, style.css, script.js, Canvas, and assets folders do.',
      descTa: 'index.html, style.css, script.js, Canvas மற்றும் assets folder-களின் பயன்.'
    },
    {
      id: 'gamedev-basics',
      number: 9,
      icon: 'gamepad-2',
      nameEn: '2D Game Development Basics',
      nameTa: '2D விளையாட்டு உருவாக்க அடிப்படைகள்',
      descEn: 'Core mechanics, objectives, controls, collision, scoring, win/lose, and genre examples.',
      descTa: 'Core mechanic, objective, controls, collision, score, win/lose மற்றும் வகை உதாரணங்கள்.'
    }
  ],
  items: [
    // ================= CATEGORY 7: DEVELOPMENT PROMPTS & AI USAGE (Q061–Q070) =================
    {
      id: 'Q061',
      category: 'prompts-ai',
      qEn: 'What is a development prompt?',
      qTa: 'Development Prompt என்றால் என்ன?',
      aEn: 'A development prompt is a clear step-by-step instruction written for your assigned 2D game that you type into Google Antigravity so the AI builds one specific part of the game at a time.',
      aTa: 'Development Prompt என்பது உங்கள் 2D game-ன் ஒரு குறிப்பிட்ட பகுதியை உருவாக்க Google Antigravity-ல் நீங்கள் type செய்யும் தெளிவான படிப்படியான அறிவுறுத்தல் (instruction) ஆகும்.',
      steps: [
        'Read the current prompt step carefully inside GameHub.',
        'Understand what feature it adds to your game.',
        'Type it manually into the Antigravity AI Agent window.'
      ],
      commands: [],
      expectedOutput: 'AI builds or updates only that specific feature of your game.',
      commonMistakes: 'Skipping earlier prompts or editing the Game ID inside the prompt.',
      troubleshooting: 'If a prompt result does not match your game objective, see FAQ Q070.',
      keywords: ['development prompt', 'what is prompt', 'ai prompt', 'step'],
      related: ['Q062', 'Q063', 'Q064']
    },
    {
      id: 'Q062',
      category: 'prompts-ai',
      qEn: 'Where can I find my allocated game\'s prompts?',
      qTa: 'என் allocated game-க்கான prompts எங்கே கிடைக்கும்?',
      aEn: 'Log in to GameHub via Workspace Login, open your Team Workspace, and click either the "Development Prompts" tab in the left sidebar or the "View Development Prompts" button on any of your allocated game cards.',
      aTa: 'GameHub-ல் Workspace Login செய்து, Team Workspace-க்குள் இடது menu-வில் உள்ள "Development Prompts" tab அல்லது உங்கள் allocated game card-ல் உள்ள "View Development Prompts" button-ஐ click செய்யுங்கள்.',
      steps: [
        'Open GameHub and click "Workspace Login".',
        'Sign in with your Team Leader credentials.',
        'Click "Development Prompts" or "View Development Prompts" on your game card.',
        'Select your Game ID to step through Prompts 01–20.'
      ],
      commands: [],
      expectedOutput: 'Only your authenticated team’s allocated games and their exact 20 prompts appear.',
      commonMistakes: 'Looking for prompts in the public Team Lookup page without logging in.',
      troubleshooting: 'If you see a "not available" error, refresh the page or inform your coordinator.',
      keywords: ['find prompts', 'where prompts', 'prompt enga', 'view prompts', 'prompt epdi podanum'],
      related: ['Q011', 'Q015', 'Q063']
    },
    {
      id: 'Q063',
      category: 'prompts-ai',
      qEn: 'Why does every game have 20 prompts?',
      qTa: 'ஏன் ஒவ்வொரு game-க்கும் 20 prompts உள்ளன?',
      aEn: 'Breaking the build into 20 small sequential steps makes development easy for beginners and keeps the code clean. Prompts 01–10 build and test Level 1. Prompts 11–20 build Level 2, integrate both stages, polish feedback, and run final checks.',
      aTa: 'ஒரு முழு game-ஐ 20 சிறிய வரிசையான படிகளாகப் பிரிப்பதால் beginners எளிதாக உருவாக்க முடியும். Prompts 01–10: Level 1 உருவாக்கம் & testing. Prompts 11–20: Level 2 உருவாக்கம், இணைப்பு மற்றும் இறுதி testing.',
      steps: [
        'Prompts 01–10: Complete Level 1 layout, controls, core rules, HUD, results/retry, and Level 1 testing.',
        'Prompts 11–20: Build Level 2, escalate difficulty/hazards, polish feedback/audio, verify level flow, and run final release checks.'
      ],
      commands: [],
      expectedOutput: 'A well-tested, two-level game built step by step with clean commits.',
      commonMistakes: 'Jumping straight to Prompt 11 before Level 1 works smoothly.',
      troubleshooting: 'Use the Level 1 and Level 2 progress bars inside Development Prompts to track every step.',
      keywords: ['20 prompts', 'level 1', 'level 2', 'sequence', 'phases'],
      related: ['Q067', 'Q068', 'Q091', 'Q092']
    },
    {
      id: 'Q064',
      category: 'prompts-ai',
      qEn: 'How do I enter my first prompt in Antigravity?',
      qTa: 'Antigravity-ல் முதல் prompt-ஐ எவ்வாறு type செய்வது?',
      aEn: 'Open your allocated game’s empty project folder in Antigravity, open the AI Agent chat panel, read Prompt 01 carefully in GameHub, manually type it into the chat box, and press Enter.',
      aTa: 'Antigravity-ல் உங்கள் game project folder-ஐத் திறந்து, AI Agent chat panel open செய்து, GameHub-ல் Prompt 01-ஐப் பார்த்து, chat box-ல் manually type செய்து Enter அழுத்துங்கள்.',
      steps: [
        'Confirm your project folder is open in Antigravity.',
        'Open GameHub → Development Prompts → Step 01 of 20.',
        'Read the prompt completely.',
        'Type Prompt 01 manually into the Antigravity Agent window and send it.',
        'Wait for it to finish, review the generated files, and test before starting Step 02.'
      ],
      commands: [],
      expectedOutput: 'Initial project structure created cleanly for your exact Game ID and title.',
      commonMistakes: 'Pasting into the wrong folder or running Prompt 01 in Terminal instead of the AI Agent chat.',
      troubleshooting: 'If you are unsure where the chat panel is, see FAQ Q055.',
      keywords: ['first prompt', 'enter first prompt', 'prompt epdi podanum', 'step 01', 'start prompt'],
      related: ['Q053', 'Q055', 'Q065', 'Q068']
    },
    {
      id: 'Q065',
      category: 'prompts-ai',
      qEn: 'Should I manually type every prompt?',
      qTa: 'ஒவ்வொரு prompt-ஐயும் நானே manually type செய்ய வேண்டுமா?',
      aEn: 'Yes. According to the event instructions, students must manually type each assigned development prompt in order. Reading and typing each step helps you understand what your game is actually building.',
      aTa: 'ஆம். நிகழ்வு வழிமுறைகளின்படி மாணவர்கள் ஒவ்வொரு assigned development prompt-ஐயும் வரிசையாக manually type செய்ய வேண்டும். இதனால் உங்கள் game எப்படி உருவாகிறது என்பதை நீங்களே நன்கு புரிந்துகொள்ளலாம்.',
      steps: [
        'Keep GameHub open on one side (or another tab/window) and Antigravity on the other.',
        'Read the prompt section by section and type it accurately.',
        'Never use tools or workarounds to bypass clipboard restrictions.'
      ],
      commands: [],
      expectedOutput: 'Authentic, hands-on development progress matching your assigned Game ID.',
      commonMistakes: 'Trying to skip reading the prompt or looking for ways to bypass restrictions.',
      troubleshooting: 'If typing long lines feels slow, take it one sentence at a time—accuracy matters more than speed.',
      keywords: ['manual typing', 'type manually', 'copy paste', 'mandatory'],
      related: ['Q064', 'Q066', 'Q068']
    },
    {
      id: 'Q066',
      category: 'prompts-ai',
      qEn: 'Why is copying and pasting restricted?',
      qTa: 'ஏன் copy-paste தடை செய்யப்பட்டுள்ளது?',
      aEn: 'Copy-paste and right-click are restricted inside the Student and Team Leader portals to protect the official prompt dataset and encourage active, hands-on learning where students read and type their own prompts manually.',
      aTa: 'அதிகாரப்பூர்வ prompt dataset-ஐப் பாதுகாக்கவும், மாணவர்கள் தாங்களாகவே படித்து புரிந்து manually type செய்யும் பழக்கத்தை ஊக்குவிக்கவும் Student மற்றும் Team Leader portals-ல் மட்டும் copy-paste மற்றும் right-click கட்டுப்படுத்தப்பட்டுள்ளன.',
      steps: [
        'Read your prompt clearly inside the Development Prompts tab.',
        'Type it manually inside Antigravity.',
        'Do NOT attempt to bypass portal restrictions.'
      ],
      commands: [],
      expectedOutput: 'Better understanding of every game feature you build and explain to evaluators.',
      commonMistakes: 'Assuming the restriction means the website is broken.',
      troubleshooting: 'Other portals (Admin, Mentor, HOD, Observer, and login pages) keep normal functionality.',
      keywords: ['copy disabled', 'paste disabled', 'right click', 'restriction', 'why blocked'],
      related: ['Q065', 'Q064', 'Q149']
    },
    {
      id: 'Q067',
      category: 'prompts-ai',
      qEn: 'Can I enter all 20 prompts at once?',
      qTa: '20 prompts-ஐயும் ஒரே நேரத்தில் enter செய்யலாமா?',
      aEn: 'No. Never enter all 20 prompts at once. Run ONE prompt at a time, inspect the generated changes, run and test the game in Chrome/Edge, verify that phase works, and then move to the next prompt.',
      aTa: 'கூடாது. 20 prompts-ஐயும் ஒரே நேரத்தில் கொடுக்க வேண்டாம். ஒரு நேரத்தில் ஒரு prompt மட்டுமே கொடுத்து, changes-ஐப் பார்த்து, browser-ல் test செய்து, அந்த phase சரியாக வேலை செய்த பின்பே அடுத்த prompt-க்குச் செல்லுங்கள்.',
      steps: [
        'Complete Prompt N.',
        'Test your game in the browser.',
        'Commit and push verified progress to GitHub.',
        'Only then click "Next →" in GameHub and start Prompt N+1.'
      ],
      commands: [],
      expectedOutput: 'Fewer bugs, cleaner Git history, and steady working builds at every phase.',
      commonMistakes: 'Dumping multiple prompts together, causing broken code that is hard to debug.',
      troubleshooting: 'If something breaks, you can fix one small step easily instead of debugging 20 steps at once.',
      keywords: ['all prompts at once', 'one by one', 'sequential', 'order'],
      related: ['Q063', 'Q068', 'Q107']
    },
    {
      id: 'Q068',
      category: 'prompts-ai',
      qEn: 'Should I wait for the previous prompt to finish?',
      qTa: 'முந்தைய prompt முடியும் வரை காத்திருக்க வேண்டுமா?',
      aEn: 'Yes. Always wait until the AI Agent finishes generating all files and stops running before testing your game or sending the next prompt.',
      aTa: 'ஆம். AI Agent அனைத்து files-ஐயும் உருவாக்கி முடித்து stop ஆகும் வரை கட்டாயம் காத்திருங்கள். அதன் பின்பே test செய்து அடுத்த prompt கொடுங்கள்.',
      steps: [
        'Watch the Agent status until it clearly shows it has finished.',
        'Save all files (File → Save All) and test in Chrome/Edge.',
        'Verify the new feature works before typing the next prompt.'
      ],
      commands: [],
      expectedOutput: 'Complete, uncorrupted files with no half-written code.',
      commonMistakes: 'Interrupting the agent mid-edit or sending two prompts back-to-back.',
      troubleshooting: 'If the agent appears stuck for several minutes, see FAQ Q122.',
      keywords: ['wait', 'finish', 'agent running', 'previous prompt'],
      related: ['Q067', 'Q122', 'Q059']
    },
    {
      id: 'Q069',
      category: 'prompts-ai',
      qEn: 'How do I continue from the previous development phase?',
      qTa: 'முந்தைய development phase-லிருந்து எவ்வாறு தொடர்வது?',
      aEn: 'Open your existing game folder in Antigravity, check which prompt step was last completed in GameHub’s Development Prompts tab (your progress is saved automatically!), verify the game runs, and continue from the next step number.',
      aTa: 'Antigravity-ல் உங்கள் பழைய game folder-ஐத் திறந்து, GameHub-ன் Development Prompts tab-ல் நீங்கள் கடைசியாக முடித்த step எது என்று பார்த்து (உங்கள் progress save ஆகியிருக்கும்), game run ஆகிறதா என்று உறுதி செய்து அடுத்த step-லிருந்து தொடருங்கள்.',
      steps: [
        'Open your existing game folder in Antigravity.',
        'Check git log --oneline to see your last saved phase commit.',
        'Check GameHub → Development Prompts to see your saved currentStep.',
        'Continue in the same conversation (or tell a new chat to inspect your existing files first).'
      ],
      commands: [
        { label: 'Check last completed phase', cmd: 'git log --oneline -n 5', note: 'Shows your 5 most recent commits' }
      ],
      expectedOutput: 'Seamless continuation without losing or rewriting earlier Level 1 work.',
      commonMistakes: 'Re-running Prompt 01 on top of a half-finished game and overwriting existing code.',
      troubleshooting: 'If you are unsure what was completed, playtest your index.html first.',
      keywords: ['continue', 'resume', 'previous phase', 'next day', 'saved progress'],
      related: ['Q057', 'Q109', 'Q130']
    },
    {
      id: 'Q070',
      category: 'prompts-ai',
      qEn: 'What should I do if AI changes my original game concept?',
      qTa: 'AI என்னுடைய original game concept-ஐ மாற்றினால் என்ன செய்வது?',
      aEn: 'Stop and ask the AI to restore your exact assigned Game ID title, core mechanic, and objective as written in GameHub. Do not accept an unrelated replacement game.',
      aTa: 'உடனே நிறுத்தி, GameHub-ல் உள்ள உங்கள் சரியான Game ID, core mechanic மற்றும் objective-ஐ மாற்றாமல் திரும்பக் கொண்டுவர AI-யிடம் சொல்லுங்கள்.',
      steps: [
        'Re-read your game’s description and objective in GameHub.',
        'Tell the AI Agent specifically what changed and ask it to keep your original mechanic and objective.',
        'Test the game again in your browser before committing.'
      ],
      commands: [],
      expectedOutput: 'Your game stays faithful to its allocated Game ID and objective.',
      commonMistakes: 'Continuing with a completely different game just because the AI generated it.',
      troubleshooting: 'Use git status / git diff before committing so you can spot unwanted rewrites early.',
      keywords: ['changed concept', 'wrong game', 'ai mistake', 'restore mechanic'],
      related: ['Q017', 'Q082', 'Q125']
    },

    // ================= CATEGORY 8: HTML, CSS & JS BASICS (Q071–Q080) =================
    {
      id: 'Q071',
      category: 'web-basics',
      qEn: 'What is HTML?',
      qTa: 'HTML என்றால் என்ன?',
      aEn: 'HTML (HyperText Markup Language) is the skeleton of your web game. It holds the page title, the game Canvas area, score/timer labels, buttons like Start and Restart, and links to your CSS and JavaScript files.',
      aTa: 'HTML என்பது உங்கள் web game-ன் எலும்புக்கூடு (structure). Title, game Canvas, score/timer, Start/Restart buttons மற்றும் CSS/JS இணைப்புகள் அனைத்தும் HTML-ல் இருக்கும்.',
      steps: [
        'Think of HTML as the structure/layout of a house.',
        'Inside your project folder, HTML lives in index.html.'
      ],
      commands: [],
      expectedOutput: 'Clear mental model of HTML as the structure of your game page.',
      commonMistakes: 'Deleting <script> or <link> tags in index.html by accident.',
      troubleshooting: 'If buttons or canvas disappear, check index.html first.',
      keywords: ['html', 'what is html', 'index.html', 'basics'],
      related: ['Q072', 'Q073', 'Q075', 'Q078']
    },
    {
      id: 'Q072',
      category: 'web-basics',
      qEn: 'What is CSS?',
      qTa: 'CSS என்றால் என்ன?',
      aEn: 'CSS (Cascading Style Sheets) controls the look and visual style of your game page—colors, background, fonts, spacing, alignment, borders, and button appearance.',
      aTa: 'CSS என்பது உங்கள் game பக்கத்தின் அழகு (styling). Colors, background, fonts, alignment, borders மற்றும் button வடிவமைப்பு ஆகியவற்றை CSS கட்டுப்படுத்தும்.',
      steps: [
        'Think of CSS as the paint, theme, and decoration of your game.',
        'Inside your project folder, CSS lives in style.css.'
      ],
      commands: [],
      expectedOutput: 'A clean, centered, readable, visually attractive game layout.',
      commonMistakes: 'Naming the file styles.css when index.html links to style.css (or vice versa).',
      troubleshooting: 'Check that the filename in <link rel="stylesheet" href="..."> matches your actual file exactly.',
      keywords: ['css', 'what is css', 'style.css', 'design', 'colors'],
      related: ['Q071', 'Q076', 'Q078', 'Q090']
    },
    {
      id: 'Q073',
      category: 'web-basics',
      qEn: 'What is JavaScript?',
      qTa: 'JavaScript என்றால் என்ன?',
      aEn: 'JavaScript is the brain of your game. It handles movement, keyboard/mouse controls, collisions, scoring, timers, Level 1 → Level 2 transitions, win/lose rules, and the Restart button.',
      aTa: 'JavaScript என்பது உங்கள் game-ன் மூளை (logic). Movement, controls, collision, score, timer, Level 1 → Level 2 மாற்றம், win/lose மற்றும் Restart அனைத்தும் JavaScript-ல் இயங்கும்.',
      steps: [
        'Think of JavaScript as the rules and action inside your game.',
        'Inside your project folder, JavaScript lives in script.js.'
      ],
      commands: [],
      expectedOutput: 'Interactive, responsive gameplay inside the browser.',
      commonMistakes: 'A tiny typo or missing bracket in script.js can stop the entire game from running.',
      troubleshooting: 'Press F12 → Console in Chrome/Edge to see the exact line number of any JavaScript error.',
      keywords: ['javascript', 'js', 'what is javascript', 'script.js', 'logic'],
      related: ['Q071', 'Q074', 'Q077', 'Q126']
    },
    {
      id: 'Q074',
      category: 'web-basics',
      qEn: 'What is HTML5 Canvas?',
      qTa: 'HTML5 Canvas என்றால் என்ன?',
      aEn: 'HTML5 Canvas (<canvas>) is the drawing board inside your webpage where JavaScript draws your player, enemies, obstacles, backgrounds, animations, and effects frame by frame.',
      aTa: 'HTML5 Canvas (<canvas>) என்பது JavaScript மூலம் உங்கள் player, obstacles, background மற்றும் animations-ஐ frame-by-frame வரையும் drawing board ஆகும்.',
      steps: [
        'index.html creates the <canvas> element.',
        'script.js gets its 2D drawing context and updates the scene continuously.'
      ],
      commands: [],
      expectedOutput: 'Smooth 2D graphics rendered right inside the browser.',
      commonMistakes: 'Making the canvas larger than the laptop screen so controls or HUD get cut off.',
      troubleshooting: 'If the canvas is blank/black, check F12 Console for JavaScript errors (Q126).',
      keywords: ['canvas', 'html5 canvas', 'drawing', '2d context'],
      related: ['Q073', 'Q084', 'Q126']
    },
    {
      id: 'Q075',
      category: 'web-basics',
      qEn: 'What is an index.html file?',
      qTa: 'index.html file என்றால் என்ன?',
      aEn: 'index.html is the main entry file of your web game. When you open your game in a browser (or deploy it online), index.html loads first and brings in your CSS and JavaScript files.',
      aTa: 'index.html என்பது உங்கள் web game-ன் முதன்மை (main) file. Browser-ல் game திறக்கும்போது முதலில் இதுதான் load ஆகி CSS மற்றும் JavaScript-ஐ இணைக்கும்.',
      steps: [
        'Keep index.html directly in the root of your project folder (not hidden in a subfolder).',
        'Double-click index.html (or open with Chrome/Edge) to playtest your game.'
      ],
      commands: [],
      expectedOutput: 'Your recommended project layout:\nGameProject/\n    index.html\n    style.css\n    script.js\n    assets/\n        images/\n        audio/\n    README.md',
      commonMistakes: 'Renaming index.html to game1.html or placing it inside a nested folder.',
      troubleshooting: 'Always keep index.html at the top level of your repository.',
      keywords: ['index.html', 'entry file', 'main file', 'project structure'],
      related: ['Q071', 'Q076', 'Q077', 'Q080']
    },
    {
      id: 'Q076',
      category: 'web-basics',
      qEn: 'What is a style.css file?',
      qTa: 'style.css file என்றால் என்ன?',
      aEn: 'style.css holds all visual styling rules (layout, colors, buttons, HUD styling, responsive centering) separately from your HTML structure so your code stays neat and easy to update.',
      aTa: 'style.css file உங்கள் game-ன் அனைத்து styling விதிகளையும் (colors, buttons, layout, HUD) HTML-லிருந்து தனியாக வைத்து code-ஐ சுத்தமாக வைத்திருக்கும்.',
      steps: [
        'Keep style.css in the same folder as index.html.',
        'Confirm index.html links to it using <link rel="stylesheet" href="style.css">.'
      ],
      commands: [],
      expectedOutput: 'Consistent, clean visual styling across desktop and laptop screens.',
      commonMistakes: 'Forgetting to stage/commit style.css when pushing to GitHub.',
      troubleshooting: 'If styles do not appear, check spelling (style.css vs styles.css) and refresh with Ctrl+Shift+R.',
      keywords: ['style.css', 'stylesheet', 'css file'],
      related: ['Q072', 'Q075', 'Q078']
    },
    {
      id: 'Q077',
      category: 'web-basics',
      qEn: 'What is a script.js file?',
      qTa: 'script.js file என்றால் என்ன?',
      aEn: 'script.js contains all the JavaScript code that powers your game—game loop, player movement, collisions, score/timer updates, Level 1/Level 2 logic, and win/lose/restart states.',
      aTa: 'script.js file உங்கள் game-ஐ இயக்கும் அனைத்து JavaScript code-ஐயும் (game loop, movement, collision, score/timer, Level 1/2, win/lose/restart) வைத்திருக்கும்.',
      steps: [
        'Keep script.js in the same folder as index.html.',
        'Link it cleanly with <script src="script.js"></script> in index.html.'
      ],
      commands: [],
      expectedOutput: 'Interactive gameplay responding to your keyboard and mouse.',
      commonMistakes: 'Using a mismatched filename (e.g., game.js vs script.js) in index.html.',
      troubleshooting: 'Press F12 → Console to see if script.js failed to load or threw a syntax error.',
      keywords: ['script.js', 'js file', 'game code'],
      related: ['Q073', 'Q075', 'Q078', 'Q127']
    },
    {
      id: 'Q078',
      category: 'web-basics',
      qEn: 'How do I connect HTML, CSS and JavaScript?',
      qTa: 'HTML, CSS மற்றும் JavaScript-ஐ எவ்வாறு இணைப்பது?',
      aEn: 'Connect CSS inside the <head> of index.html using <link rel="stylesheet" href="style.css"> and connect JavaScript right before </body> using <script src="script.js"></script>.',
      aTa: 'index.html-ன் <head>-க்குள் <link rel="stylesheet" href="style.css"> என்றும், </body>-க்கு முன்பு <script src="script.js"></script> என்றும் இணைக்க வேண்டும்.',
      steps: [
        'Check your project folder structure:\nGameProject/\n    index.html\n    style.css\n    script.js\n    assets/\n        images/\n        audio/\n    README.md',
        'Verify the exact filenames match your <link> and <script> tags (case-sensitive on GitHub/Linux!).'
      ],
      commands: [
        { label: 'HTML link & script tags', cmd: '<link rel="stylesheet" href="style.css">\n<script src="script.js"></script>', note: 'Place <link> in <head> and <script> before </body>' }
      ],
      expectedOutput: 'Your page loads styled with CSS and runs interactively with JavaScript.',
      commonMistakes: 'Using absolute Windows paths like C:\\Users\\... instead of relative paths like style.css.',
      troubleshooting: 'Always use relative filenames (style.css, script.js, assets/images/player.png).',
      keywords: ['connect html css js', 'link css', 'script tag', 'project structure'],
      related: ['Q075', 'Q076', 'Q077', 'Q079']
    },
    {
      id: 'Q079',
      category: 'web-basics',
      qEn: 'Where should I store game images and audio?',
      qTa: 'Game images மற்றும் audio files-ஐ எங்கே சேமிக்க வேண்டும்?',
      aEn: 'Keep images inside assets/images/ and sound effects inside assets/audio/ inside your game project folder. Always use relative paths like assets/images/player.png so they still work after pushing to GitHub.',
      aTa: 'உங்கள் project folder-க்குள் assets/images/ (படங்கள்) மற்றும் assets/audio/ (ஒலிகள்) என்ற folders-ல் சேமியுங்கள். GitHub-க்குப் பிறகும் வேலை செய்ய relative paths (assets/images/...) பயன்படுத்துங்கள்.',
      steps: [
        'Create assets/images/ for PNG/SVG sprites and backgrounds.',
        'Create assets/audio/ for MP3/WAV/OGG sound cues.',
        'Reference them using relative paths (e.g., assets/images/hero.png).',
        'Remember to git add assets/ before committing!'
      ],
      commands: [
        { label: 'Stage assets folder when committing', cmd: 'git add assets/', note: 'Ensures images and sounds are pushed to GitHub' }
      ],
      expectedOutput: 'Clean project organization:\nGameProject/\n    index.html\n    style.css\n    script.js\n    assets/\n        images/\n        audio/\n    README.md',
      commonMistakes: 'Linking to files sitting in Downloads/ or using C:\\ paths that break on other PCs.',
      troubleshooting: 'If images or sounds fail to load, see FAQ Q128.',
      keywords: ['assets', 'images', 'audio', 'sound', 'folder structure', 'sprites'],
      related: ['Q075', 'Q104', 'Q128']
    },
    {
      id: 'Q080',
      category: 'web-basics',
      qEn: 'How do I open and run my game in a browser?',
      qTa: 'என்னுடைய game-ஐ browser-ல் எவ்வாறு open செய்து run செய்வது?',
      aEn: 'Open your project folder in File Explorer (or Finder), right-click index.html, and choose "Open with → Google Chrome" (or Microsoft Edge). Refresh the browser (F5) after every code edit.',
      aTa: 'File Explorer-ல் உங்கள் project folder சென்று, index.html-ஐ right-click செய்து "Open with → Google Chrome" (அல்லது Edge) தேர்வு செய்யுங்கள். ஒவ்வொரு மாற்றத்திற்கும் பின் F5 அழுத்தி refresh செய்யுங்கள்.',
      steps: [
        'Save all files in Antigravity (Ctrl+S).',
        'Open your game folder and double-click index.html (or Open with Chrome/Edge).',
        'Test gameplay, controls, score, timer, and both levels.',
        'After making edits, press F5 (or Ctrl+Shift+R) in the browser to see updates.'
      ],
      commands: [],
      expectedOutput: 'Your 2D game launches and runs live in Chrome or Edge.',
      commonMistakes: 'Forgetting to save files in Antigravity or forgetting to refresh the browser.',
      troubleshooting: 'If it shows a blank or black screen, press F12 → Console and see FAQ Q126.',
      keywords: ['run game', 'open game', 'game run agala', 'run my game', 'test browser'],
      related: ['Q028', 'Q075', 'Q126']
    },

    // ================= CATEGORY 9: 2D GAME DEVELOPMENT BASICS (Q081–Q090) =================
    {
      id: 'Q081',
      category: 'gamedev-basics',
      qEn: 'What is a 2D game?',
      qTa: '2D game என்றால் என்ன?',
      aEn: 'A 2D game takes place on a flat two-dimensional plane (X for left/right and Y for up/down). Classic genres include platformers, racing, puzzles, adventure, arcade, simulation, and strategy games.',
      aTa: '2D game என்பது X (இடது/வலது) மற்றும் Y (மேல்/கீழ்) ஆகிய இரு பரிமாணங்களில் இயங்கும் விளையாட்டு. Platformer, racing, puzzle, adventure, arcade, simulation மற்றும் strategy ஆகியவை முக்கிய வகைகள்.',
      steps: [
        'Identify which genre your allocated Game ID belongs to.',
        'Keep visuals crisp and readable on the 2D Canvas.'
      ],
      commands: [],
      expectedOutput: 'Clear understanding of X/Y positioning for your 2D game objects.',
      commonMistakes: 'Trying to add complex 3D engines instead of focusing on smooth 2D gameplay.',
      troubleshooting: 'Stick to the assigned 2D mechanic and objective from GameHub.',
      keywords: ['2d game', 'what is 2d', 'genres', 'x y'],
      related: ['Q082', 'Q083', 'Q084']
    },
    {
      id: 'Q082',
      category: 'gamedev-basics',
      qEn: 'What is a core game mechanic?',
      qTa: 'Core game mechanic என்றால் என்ன?',
      aEn: 'The core game mechanic is the main repeated action the player performs. Examples by genre (for learning only—always keep YOUR allocated game’s own mechanic!):\n• Platformer: run and jump across ledges\n• Racing: steer/dodge traffic or switch tracks\n• Puzzle: rotate/match/push tiles into targets\n• Adventure: explore and collect keys to unlock doors\n• Arcade: dodge hazards and hit moving targets\n• Simulation: manage resources/timers efficiently\n• Strategy: place or command units to protect a goal.',
      aTa: 'Core game mechanic என்பது player மீண்டும் மீண்டும் செய்யும் முக்கிய செயல். (கற்றலுக்காக சில உதாரணங்கள்—எப்போதும் உங்கள் allocated game-ன் சொந்த mechanic-ஐயே பின்பற்றுங்கள்!)\n• Platformer: ஓடி jump செய்வது\n• Racing: steer செய்து obstacles தவிர்ப்பது\n• Puzzle: tiles rotate/match/push செய்வது\n• Adventure: explore செய்து keys சேகரிப்பது\n• Arcade: hazards தவிர்த்து targets அடிப்பது\n• Simulation: resources/timers நிர்வகிப்பது\n• Strategy: units/defenses அமைப்பது.',
      steps: [
        'Read the "Core mechanic" and "Description" of your allocated Game ID in GameHub.',
        'Verify your Level 1 teaches that exact mechanic clearly.'
      ],
      commands: [],
      expectedOutput: 'Your game centers squarely on its officially assigned mechanic.',
      commonMistakes: 'Replacing your assigned mechanic with an unrelated example game.',
      troubleshooting: 'See FAQ Q070 if AI drifts away from your assigned mechanic.',
      keywords: ['core mechanic', 'mechanic', 'genre examples', 'platformer', 'racing', 'puzzle', 'arcade', 'simulation', 'strategy', 'adventure'],
      related: ['Q017', 'Q070', 'Q083']
    },
    {
      id: 'Q083',
      category: 'gamedev-basics',
      qEn: 'What is a gameplay objective?',
      qTa: 'Gameplay objective என்றால் என்ன?',
      aEn: 'The objective is the clear goal the player tries to reach to win a level (for example reaching a finish line, completing a circuit, collecting required items, or scoring enough points before time runs out).',
      aTa: 'Objective என்பது ஒரு level-ல் வெற்றி பெற player அடைய வேண்டிய தெளிவான இலக்கு (எ.கா. finish line அடைவது, puzzle தீர்ப்பது, items சேகரிப்பது, அல்லது நேரத்திற்குள் target score எடுப்பது).',
      steps: [
        'Check your game’s exact Objective field in GameHub.',
        'Display a short, clear objective hint on the start screen or HUD.'
      ],
      commands: [],
      expectedOutput: 'A judge or new player understands how to win within 5 seconds.',
      commonMistakes: 'Building a game where the player can move around forever with no clear win goal.',
      troubleshooting: 'Make sure winning triggers a clear Victory / Level Complete screen.',
      keywords: ['objective', 'goal', 'win goal', 'gameplay objective'],
      related: ['Q017', 'Q082', 'Q088']
    },
    {
      id: 'Q084',
      category: 'gamedev-basics',
      qEn: 'How do I create a playable character?',
      qTa: 'Playable character-ஐ எவ்வாறு உருவாக்குவது?',
      aEn: 'Represent the player with an object storing position (x, y), size (width, height), speed, and state—and draw it on the Canvas every frame using shapes or a sprite image.',
      aTa: 'Player-ஐ x, y position, width, height மற்றும் speed உள்ள ஒரு object-ஆக உருவாக்கி, ஒவ்வொரு frame-லும் Canvas-ல் shape அல்லது sprite image-ஆக வரைய வேண்டும்.',
      steps: [
        'Define the player object in script.js during the early prompts.',
        'Draw it clearly with high contrast against the background.',
        'Clamp its position so it stays inside the playable screen boundaries.'
      ],
      commands: [],
      expectedOutput: 'A clearly visible character/object that stays inside the playfield.',
      commonMistakes: 'Matching player color too closely to the background or letting it walk off-screen.',
      troubleshooting: 'Ask Antigravity to highlight the player and enforce canvas boundary checks.',
      keywords: ['character', 'player', 'sprite', 'avatar'],
      related: ['Q074', 'Q085', 'Q127']
    },
    {
      id: 'Q085',
      category: 'gamedev-basics',
      qEn: 'How do I add keyboard and mouse controls?',
      qTa: 'Keyboard மற்றும் mouse controls எவ்வாறு சேர்ப்பது?',
      aEn: 'JavaScript listens for keydown/keyup events (like Arrow keys, WASD, or Space) and mouse/click events on the Canvas. For best usability, support both Arrow keys and WASD for movement games, and show a short control hint on screen.',
      aTa: 'JavaScript-ல் keydown/keyup (Arrow keys, WASD, Space) மற்றும் mouse/click events மூலம் controls அமைக்கப்படும். திரையில் control hint காட்டினால் விளையாடுபவர்களுக்கு எளிதாக இருக்கும்.',
      steps: [
        'Use e.preventDefault() on Arrow/Space keys so the browser page does not scroll accidentally.',
        'Test every control key right after Prompt 05.',
        'Display a compact controls legend on the screen (e.g., Arrows / WASD / Click).'
      ],
      commands: [],
      expectedOutput: 'Instant, smooth response when pressing keys or clicking the Canvas.',
      commonMistakes: 'Pressing Space/Arrow keys and scrolling the webpage instead of moving the player.',
      troubleshooting: 'If controls do not respond, see FAQ Q127.',
      keywords: ['controls', 'keyboard', 'mouse', 'arrow keys', 'wasd', 'click'],
      related: ['Q084', 'Q127']
    },
    {
      id: 'Q086',
      category: 'gamedev-basics',
      qEn: 'What is collision detection?',
      qTa: 'Collision detection என்றால் என்ன?',
      aEn: 'Collision detection checks when two game objects touch or overlap—such as a player hitting a wall, collecting a coin, touching a hazard, or reaching the finish goal.',
      aTa: 'Collision detection என்பது இரண்டு game objects ஒன்றையொன்று தொடுகிறதா என்று சரிபார்ப்பது (எ.கா. சுவரில் இடிப்பது, coin எடுப்பது, obstacle-ல் மோதுவது, goal அடைவது).',
      steps: [
        'Test collecting a reward/target—score or progress should increase once.',
        'Test hitting a wall or boundary—player should stop or bounce properly.',
        'Test touching a hazard—lives should decrease or lose state should trigger.'
      ],
      commands: [],
      expectedOutput: 'Accurate, fair hits with no invisible walls or objects passing straight through.',
      commonMistakes: 'Using wrong hitbox dimensions so the player loses before visually touching an obstacle.',
      troubleshooting: 'Ask Antigravity to align collision boxes with each object’s drawn position and size.',
      keywords: ['collision', 'hitbox', 'overlap', 'hit detection'],
      related: ['Q087', 'Q088', 'Q097']
    },
    {
      id: 'Q087',
      category: 'gamedev-basics',
      qEn: 'How do I add a score and timer?',
      qTa: 'Score மற்றும் timer எவ்வாறு சேர்ப்பது?',
      aEn: 'Store score and timeLeft (or elapsedTime) as variables in script.js, update them inside your game loop or when events happen, and display them in a clear HUD bar on screen.',
      aTa: 'script.js-ல் score மற்றும் timeLeft/elapsedTime variables வைத்து, gameplay நடக்கும்போது update செய்து, திரையின் மேலே HUD bar-ல் தெளிவாகக் காட்டுங்கள்.',
      steps: [
        'Track score when the player completes actions or collects objectives.',
        'Track countdown timer or elapsed timer using elapsed frame time.',
        'Reset score/timer accurately when restarting the game or level.'
      ],
      commands: [],
      expectedOutput: 'Live, accurate score/timer numbers visible at all times during gameplay.',
      commonMistakes: 'Forgetting to reset the timer/score on Restart so old numbers carry over.',
      troubleshooting: 'Stop the timer immediately on Win/Game Over so it freezes at the final value.',
      keywords: ['score', 'timer', 'hud', 'points', 'countdown'],
      related: ['Q088', 'Q089', 'Q098']
    },
    {
      id: 'Q088',
      category: 'gamedev-basics',
      qEn: 'How do I create win and lose conditions?',
      qTa: 'Win மற்றும் lose conditions எவ்வாறு உருவாக்குவது?',
      aEn: 'Define exact rules for victory (completing the objective or both levels) and defeat (losing all lives, running out of time, or failing a puzzle limit). Pause active gameplay and display a clear overlay with Restart.',
      aTa: 'வெற்றி (objective அல்லது இரு levels முடிப்பது) மற்றும் தோல்வி (lives முடிவது அல்லது நேரம் முடிவது) ஆகிய இரண்டிற்கும் தெளிவான விதிகளை அமைத்து, முடிவில் Restart button உடன் screen காட்டுங்கள்.',
      steps: [
        'Test winning Level 1 → transitions to Level 2 (or shows Level 1 Complete).',
        'Test winning Level 2 → shows final Victory screen with score.',
        'Test losing → shows clear Game Over screen with Retry/Restart.'
      ],
      commands: [],
      expectedOutput: 'Both Win and Lose states trigger reliably and freeze gameplay cleanly.',
      commonMistakes: 'Forgetting to stop obstacles/timers after Game Over.',
      troubleshooting: 'Use a single gameState variable (menu, playing, levelComplete, win, lose).',
      keywords: ['win', 'lose', 'game over', 'victory', 'conditions'],
      related: ['Q083', 'Q087', 'Q089']
    },
    {
      id: 'Q089',
      category: 'gamedev-basics',
      qEn: 'How do I create a restart button?',
      qTa: 'Restart button எவ்வாறு உருவாக்குவது?',
      aEn: 'Add a clearly visible Restart / Retry button on both the Game Over / Victory screen and in the HUD. Clicking it should reset player position, obstacles, score/level state cleanly without refreshing the browser page.',
      aTa: 'Game Over / Victory screen-லும் HUD-லும் ஒரு தெளிவான Restart / Retry button வையுங்கள். அதை click செய்தால் browser refresh செய்யாமலே player, obstacles, score மற்றும் level அனைத்தும் reset ஆக வேண்டும்.',
      steps: [
        'Create a single resetGame() or resetLevel() function in script.js.',
        'Clear active timers, enemies, and movement key states before restarting.',
        'Test pressing Restart 3 times in a row to make sure speed does NOT double!'
      ],
      commands: [],
      expectedOutput: 'Clean, instant restart with zero leftover bugs or speed-ups.',
      commonMistakes: 'Calling requestAnimationFrame or setInterval again without stopping the previous one.',
      troubleshooting: 'Ask Antigravity to ensure only ONE game loop runs after clicking Restart.',
      keywords: ['restart', 'retry', 'reset button', 'play again'],
      related: ['Q087', 'Q088', 'Q099']
    },
    {
      id: 'Q090',
      category: 'gamedev-basics',
      qEn: 'How do I make my game visually attractive?',
      qTa: 'என் game-ஐ பார்க்க அழகாக (visually attractive) மாற்றுவது எப்படி?',
      aEn: 'Use a consistent color palette, strong contrast between the player/hazards and background, smooth feedback (particles, hit flashes, subtle screen shake), clean typography for the HUD, and simple sound cues.',
      aTa: 'சீரான color palette, player மற்றும் background இடையே நல்ல contrast, சிறிய animations/particles, சுத்தமான HUD font மற்றும் sound cues பயன்படுத்தினால் game மிகவும் அழகாகத் தெரியும்.',
      steps: [
        'Make sure the player, collectibles, hazards, and walls are instantly distinguishable.',
        'Add visual feedback on scoring, collisions, and level transitions (Prompts 16–17).',
        'Keep text readable and avoid cluttering the playable Canvas.'
      ],
      commands: [],
      expectedOutput: 'A polished, cohesive 2D game that feels responsive and enjoyable to play.',
      commonMistakes: 'Adding overly bright flashing backgrounds that hide obstacles or hurt readability.',
      troubleshooting: 'Test on a regular laptop screen to verify readability and contrast.',
      keywords: ['graphics', 'visuals', 'ui', 'polish', 'attractive', 'animations', 'sound'],
      related: ['Q072', 'Q074', 'Q148']
    }
  ]
});
