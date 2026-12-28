'use strict';

window.FAQ_DATA_PARTS = window.FAQ_DATA_PARTS || [];

window.FAQ_DATA_PARTS.push({
  categories: [
    {
      id: 'level-development',
      number: 10,
      icon: 'layers',
      nameEn: 'Level 1 & Level 2 Development',
      nameTa: 'Level 1 & Level 2 உருவாக்கம்',
      descEn: 'Build Level 1 to teach the mechanic and Level 2 to add challenge without changing the goal.',
      descTa: 'Level 1 மற்றும் Level 2 வடிவமைப்பு, difficulty, மாற்றம் மற்றும் testing.'
    },
    {
      id: 'git-commit-push',
      number: 11,
      icon: 'git-commit',
      nameEn: 'Git Commit & GitHub Push',
      nameTa: 'Git Commit & GitHub Push',
      descEn: 'Review changes, stage files, commit meaningfully, push safely, and verify on GitHub.',
      descTa: 'மாற்றங்களைப் பார்ப்பது, stage, commit, push மற்றும் GitHub-ல் சரிபார்ப்பது.'
    },
    {
      id: 'git-errors',
      number: 12,
      icon: 'alert-triangle',
      nameEn: 'Common Git & GitHub Errors',
      nameTa: 'பொதுவான Git & GitHub பிழைகள்',
      descEn: 'Safe step-by-step solutions for the 10 most common Git and GitHub error messages.',
      descTa: 'பொதுவாக வரும் 10 Git & GitHub error messages-க்கான பாதுகாப்பான தீர்வுகள்.'
    }
  ],
  items: [
    // ================= CATEGORY 10: LEVEL 1 & LEVEL 2 (Q091–Q100) =================
    {
      id: 'Q091',
      category: 'level-development',
      qEn: 'What should Level 1 contain?',
      qTa: 'Level 1-ல் என்ன இருக்க வேண்டும்?',
      aEn: 'Level 1 (built in Prompts 01–10) should clearly introduce and teach your assigned game’s core mechanic in a fair, welcoming layout with working controls, HUD, score/timer, win/lose states, and Retry/Restart.',
      aTa: 'Level 1 (Prompts 01–10) உங்கள் assigned game-ன் core mechanic-ஐ எளிமையாகவும் தெளிவாகவும் அறிமுகப்படுத்த வேண்டும். Controls, HUD, score/timer, win/lose மற்றும் Restart அனைத்தும் இதில் சரியாக இயங்க வேண்டும்.',
      steps: [
        'Check your game’s "Level 1 focus" field in GameHub.',
        'Make sure a new player can understand the goal and complete Level 1 fairly.',
        'Fully test Level 1 before beginning Prompt 11.'
      ],
      commands: [],
      expectedOutput: 'A complete, playable Level 1 that teaches the exact assigned mechanic.',
      commonMistakes: 'Making Level 1 unfairly hard or skipping Level 1 testing.',
      troubleshooting: 'Adjust speed, spawn rates, or time limits if Level 1 feels frustrating.',
      keywords: ['level 1', 'stage 1', 'first level', 'level 1 focus'],
      related: ['Q063', 'Q092', 'Q093', 'Q100']
    },
    {
      id: 'Q092',
      category: 'level-development',
      qEn: 'What should Level 2 contain?',
      qTa: 'Level 2-ல் என்ன இருக்க வேண்டும்?',
      aEn: 'Level 2 (built in Prompts 11–20) should keep the exact same core mechanic and objective as Level 1 while adding the assigned advanced challenge—such as moving obstacles, tighter timing, extra targets, or shifting layouts.',
      aTa: 'Level 2 (Prompts 11–20) அதே core mechanic மற்றும் objective-ஐ வைத்துக்கொண்டே, assigned advanced challenge (moving obstacles, குறைந்த நேரம், அதிக targets, புதிய layout) சேர்க்க வேண்டும்.',
      steps: [
        'Read your game’s "Level 2 focus" field in GameHub.',
        'Verify Level 2 feels noticeably harder and more exciting than Level 1.',
        'Verify completing Level 2 shows the final Victory screen.'
      ],
      commands: [],
      expectedOutput: 'An engaging second stage that escalates the assigned mechanic without changing the objective.',
      commonMistakes: 'Turning Level 2 into a completely unrelated game or only changing the background color.',
      troubleshooting: 'Compare Level 2 side by side with Level 1 to confirm real gameplay escalation.',
      keywords: ['level 2', 'stage 2', 'second level', 'level 2 focus'],
      related: ['Q091', 'Q093', 'Q094', 'Q096']
    },
    {
      id: 'Q093',
      category: 'level-development',
      qEn: 'How should Level 2 be harder than Level 1?',
      qTa: 'Level 2 எவ்வாறு Level 1-ஐ விட கடினமாக இருக்க வேண்டும்?',
      aEn: 'Increase challenge fairly without making the game impossible: add slightly faster hazards, new obstacle patterns, a tighter time/move limit, or multi-step targets related to your assigned mechanic.',
      aTa: 'விளையாட முடியாத அளவுக்குக் கடினமாக்காமல், நியாயமாக challenge-ஐ உயர்த்துங்கள்: வேகமான obstacles, புதிய patterns, குறைந்த நேரம்/moves அல்லது கூடுதல் targets சேர்க்கலாம்.',
      steps: [
        'Keep the player’s controls familiar from Level 1.',
        'Introduce 1–2 meaningful new challenges from your Level 2 focus.',
        'Playtest Level 2 start to finish to prove it is actually winnable!'
      ],
      commands: [],
      expectedOutput: 'Level 2 takes more skill than Level 1 while staying 100% beatable.',
      commonMistakes: 'Making hazards so fast that players lose instantly with zero chance to react.',
      troubleshooting: 'If you cannot beat Level 2 yourself in 3 tries, tune the difficulty down slightly.',
      keywords: ['difficulty', 'harder', 'level 2 harder', 'balance'],
      related: ['Q092', 'Q096', 'Q097']
    },
    {
      id: 'Q094',
      category: 'level-development',
      qEn: 'How do I transition between two levels?',
      qTa: 'Level 1-லிருந்து Level 2-க்கு எவ்வாறு மாறுவது (transition)?',
      aEn: 'When the player completes Level 1’s objective, display a brief "Level 1 Complete!" overlay with a "Start Level 2" button (or smooth auto-transition). Reset Level 1 obstacles and load Level 2’s layout cleanly while preserving the score.',
      aTa: 'Level 1 முடிந்ததும் "Level 1 Complete!" screen மற்றும் "Start Level 2" button காட்டுங்கள். பழைய obstacles-ஐ reset செய்து, score-ஐ வைத்துக்கொண்டே Level 2 layout-ஐ load செய்யுங்கள்.',
      steps: [
        'Show the player’s Level 1 score and clear confirmation.',
        'Load Level 2 layout when the player clicks "Next Level / Start Level 2".',
        'Reset player starting position, level timer (if per-level), and clear old projectiles/hazards.'
      ],
      commands: [],
      expectedOutput: 'Smooth, bug-free jump from Level 1 to Level 2 with zero leftover obstacles.',
      commonMistakes: 'Leaving Level 1 hazards active on screen after Level 2 begins.',
      troubleshooting: 'Test beating Level 1 directly and verify the HUD badge changes to "Level 2".',
      keywords: ['level transition', 'next level', 'switch level', 'stage transition'],
      related: ['Q098', 'Q099', 'Q100']
    },
    {
      id: 'Q095',
      category: 'level-development',
      qEn: 'Can both levels use the same background?',
      qTa: 'இரு levels-க்கும் ஒரே background பயன்படுத்தலாமா?',
      aEn: 'Yes, they can share the same base style or theme, though subtle visual differences (such as a darker tint, different layout colors, or a clear "Level 2" HUD badge) help players immediately feel the progression.',
      aTa: 'ஆம், ஒரே theme பயன்படுத்தலாம். ஆனால் சிறிய color மாற்றம், புதிய layout அல்லது தெளிவான "Level 2" HUD badge வைத்தால் புதிய level தொடங்கியதை player உடனே உணர்வார்.',
      steps: [
        'Keep the overall visual identity consistent across both levels.',
        'Update the HUD label clearly (Level 1 / Level 2).',
        'Optionally adjust accent tint or background lighting for Level 2.'
      ],
      commands: [],
      expectedOutput: 'Cohesive theme where Level 2 is instantly recognizable.',
      commonMistakes: 'Changing colors so drastically that obstacles become hard to see.',
      troubleshooting: 'Always check foreground-to-background contrast in both levels.',
      keywords: ['background', 'same theme', 'level 2 background', 'visuals'],
      related: ['Q090', 'Q092']
    },
    {
      id: 'Q096',
      category: 'level-development',
      qEn: 'How do I increase game difficulty?',
      qTa: 'Game difficulty-ஐ எவ்வாறு அதிகரிப்பது?',
      aEn: 'Keep difficulty configurable using simple constants (speed, spawn interval, target count, time limit, or obstacle count) inside script.js so you can tune values easily per level.',
      aTa: 'script.js-ல் speed, spawn rate, target count, time limit போன்ற எளிய constants வைத்து Level 1 மற்றும் Level 2-க்கு ஏற்ப difficulty-ஐ எளிதாக மாற்றலாம்.',
      steps: [
        'Define a level config object for Level 1 and Level 2.',
        'Tune one variable at a time and re-test in Chrome/Edge.'
      ],
      commands: [],
      expectedOutput: 'Well-paced challenge progression that feels rewarding.',
      commonMistakes: 'Changing five difficulty parameters at once without playtesting.',
      troubleshooting: 'Ask a teammate to try both levels—fresh eyes spot unfair difficulty quickly.',
      keywords: ['increase difficulty', 'tuning', 'speed', 'spawn rate'],
      related: ['Q093', 'Q097']
    },
    {
      id: 'Q097',
      category: 'level-development',
      qEn: 'How do I add obstacles and challenges?',
      qTa: 'Obstacles மற்றும் challenges எவ்வாறு சேர்ப்பது?',
      aEn: 'Add hazards that fit your game’s theme and mechanic (for example moving barriers, rotating blockers, patrol enemies, falling items, or tighter puzzle constraints) with clear visual telegraphing before impact.',
      aTa: 'உங்கள் game theme-க்குப் பொருந்தும் obstacles (moving barriers, patrol enemies, falling hazards, tighter puzzle rules) தெளிவான எச்சரிக்கை (visual cue) உடன் சேருங்கள்.',
      steps: [
        'Give obstacles a distinct color/shape so players spot them instantly.',
        'Ensure obstacles never spawn directly on top of the player.',
        'Verify collisions trigger cleanly when touched.'
      ],
      commands: [],
      expectedOutput: 'Fair, exciting obstacles that reward skill and timing.',
      commonMistakes: 'Unavoidable walls blocking the entire path with no way to pass.',
      troubleshooting: 'Always test that a safe playable path exists through every obstacle pattern.',
      keywords: ['obstacles', 'hazards', 'enemies', 'challenges'],
      related: ['Q086', 'Q093', 'Q096']
    },
    {
      id: 'Q098',
      category: 'level-development',
      qEn: 'How do I preserve the score between levels?',
      qTa: 'Level 1-லிருந்து Level 2-க்கு score-ஐ எவ்வாறு தொடர்ந்து வைத்திருப்பது?',
      aEn: 'Store totalScore outside the per-level reset function. When transitioning from Level 1 to Level 2, keep totalScore untouched and only reset level-specific items like positions, obstacles, and level timers.',
      aTa: 'totalScore variable-ஐ level reset function-க்கு வெளியே வைத்திருங்கள். Level 1 → Level 2 மாறும்போது player position, obstacles, level timer மட்டும் reset ஆக வேண்டும்; score தொடர வேண்டும்.',
      steps: [
        'Play through Level 1 and note your score (e.g., 120).',
        'Advance to Level 2 and confirm the HUD still starts at 120.',
        'Score points in Level 2 and verify they add on top of 120.'
      ],
      commands: [],
      expectedOutput: 'Cumulative score carried cleanly across both levels.',
      commonMistakes: 'Calling full resetGame() during a level transition, wiping the score back to 0.',
      troubleshooting: 'Separate resetLevel() from full resetGame().',
      keywords: ['preserve score', 'keep score', 'total score', 'between levels'],
      related: ['Q087', 'Q094', 'Q099']
    },
    {
      id: 'Q099',
      category: 'level-development',
      qEn: 'How do I restart a particular level?',
      qTa: 'ஒரு குறிப்பிட்ட level-ஐ மட்டும் எவ்வாறு restart செய்வது?',
      aEn: 'Use a retryCurrentLevel() function that restores the player, obstacles, and timer for the current level number (1 or 2) without kicking the player back to Level 1 unexpectedly.',
      aTa: 'retryCurrentLevel() function மூலம் இப்போது விளையாடும் level (1 அல்லது 2)-ன் player, obstacles மற்றும் timer-ஐ மட்டும் reset செய்யலாம்.',
      steps: [
        'Track currentLevel (1 or 2).',
        'On Retry, pass currentLevel into your level loader.',
        'Provide a separate "Restart Game (Level 1)" option on final Victory/Menu screens.'
      ],
      commands: [],
      expectedOutput: 'Players can retry Level 2 without having to replay Level 1 every time.',
      commonMistakes: 'Leaving dead/old enemies or double speed when restarting Level 2.',
      troubleshooting: 'Always clear intervals and reset held key flags on level retry.',
      keywords: ['restart level', 'retry level 2', 'current level'],
      related: ['Q089', 'Q094', 'Q098']
    },
    {
      id: 'Q100',
      category: 'level-development',
      qEn: 'How do I confirm that both levels are playable?',
      qTa: 'இரு levels-ம் சரியாக விளையாட முடியுமா என்று எவ்வாறு உறுதி செய்வது?',
      aEn: 'Do one complete human playtest from start to finish: start on Level 1, win Level 1, transition to Level 2, win Level 2, test losing, and test restarting.',
      aTa: 'முதலில் இருந்து இறுதி வரை நீங்களே ஒருமுறை முழுமையாக விளையாடிப் பாருங்கள்: Level 1 தொடக்கம் → வெற்றி → Level 2 → வெற்றி → தோல்வி → Restart.',
      steps: [
        'Check F12 Console for zero red errors.',
        'Complete Level 1 honestly without cheating.',
        'Confirm Level 2 starts cleanly and preserves score.',
        'Complete Level 2 and confirm the Victory screen appears.',
        'Trigger Lose / Game Over and confirm Restart works properly.'
      ],
      commands: [],
      expectedOutput: 'Confidence that evaluators can play both levels smoothly without bugs.',
      commonMistakes: 'Submitting after testing only Level 1.',
      troubleshooting: 'If you hit any bug during the playtest, fix it before your final commit and push.',
      keywords: ['test both levels', 'playable', 'qa', 'verify levels'],
      related: ['Q141', 'Q142', 'Q148']
    },

    // ================= CATEGORY 11: GIT COMMIT & PUSH (Q101–Q110) =================
    {
      id: 'Q101',
      category: 'git-commit-push',
      qEn: 'What is a Git commit?',
      qTa: 'Git commit என்றால் என்ன?',
      aEn: 'A Git commit is a saved checkpoint (snapshot) of your project files with a short message describing what you finished—for example "Phase 01 - Initialize game project".',
      aTa: 'Git commit என்பது நீங்கள் முடித்த பணியை ஒரு சுருக்கமான message உடன் (உதாரணம்: "Phase 01 - Initialize game project") சேமிக்கும் ஒரு checkpoint ஆகும்.',
      steps: [
        'Check changes with git status.',
        'Stage the files you want to save with git add.',
        'Create the snapshot with git commit -m "Meaningful message".'
      ],
      commands: [
        { label: 'Create a meaningful commit', cmd: 'git commit -m "Phase 01 - Initialize game project"', note: 'Describe the actual phase you completed' }
      ],
      expectedOutput: 'A new commit hash recorded in git log --oneline.',
      commonMistakes: 'Writing vague messages like "update" or "asdf", or making fake/empty commits.',
      troubleshooting: 'If commit says "Author identity unknown", see FAQ Q112.',
      keywords: ['git commit', 'what is commit', 'checkpoint', 'snapshot'],
      related: ['Q102', 'Q104', 'Q105', 'Q109']
    },
    {
      id: 'Q102',
      category: 'git-commit-push',
      qEn: 'What is the difference between Save, Commit and Push?',
      qTa: 'Save, Commit மற்றும் Push ஆகியவற்றிற்கு என்ன வித்தியாசம்?',
      aEn: '• Save (Ctrl+S): writes your edited file to your local computer disk only.\n• Commit (git commit): records a permanent local checkpoint inside Git.\n• Push (git push): uploads your local commits to GitHub online so teammates, mentors, and GameHub can see them.',
      aTa: '• Save (Ctrl+S): file-ஐ உங்கள் computer-ல் மட்டும் சேமிக்கும்.\n• Commit (git commit): உங்கள் computer-ல் உள்ள Git history-ல் checkpoint உருவாக்கும்.\n• Push (git push): அந்த commits-ஐ online GitHub-க்கு upload செய்யும்.',
      steps: [
        'Save files in Antigravity (Ctrl+S).',
        'Stage and commit in Terminal (git add + git commit).',
        'Upload to GitHub (git push).'
      ],
      commands: [],
      expectedOutput: 'Your latest verified work is safely stored locally AND live on GitHub.',
      commonMistakes: 'Saving in Antigravity and wondering why GitHub and GameHub do not show changes.',
      troubleshooting: 'Always run all three steps after finishing each major phase.',
      keywords: ['save commit push', 'difference', 'git workflow'],
      related: ['Q060', 'Q105', 'Q106']
    },
    {
      id: 'Q103',
      category: 'git-commit-push',
      qEn: 'How do I check which files have changed?',
      qTa: 'எந்த files மாற்றப்பட்டுள்ளன என்று எவ்வாறு பார்ப்பது?',
      aEn: 'Run git status to list modified, new (untracked), and staged files. Run git diff --cached after staging to review exactly what will go into your commit.',
      aTa: 'git status run செய்தால் மாறிய மற்றும் புதிய files பட்டியல் தெரியும். Stage செய்த பின் git diff --cached மூலம் commit-க்குள் செல்லும் மாற்றங்களைப் பார்க்கலாம்.',
      steps: [
        'Open terminal inside your project folder.',
        'Run git status to see changed and untracked files.',
        'After staging, run git diff --cached to double-check before committing.'
      ],
      commands: [
        { label: 'Review changes', cmd: 'git status', note: 'Red = unstaged, Green = staged' },
        { label: 'Review staged changes', cmd: 'git diff --cached', note: 'Shows exact lines ready to commit' }
      ],
      expectedOutput: 'Clear summary of every modified or new file before committing.',
      commonMistakes: 'Blindly staging temporary or unwanted files without checking git status first.',
      troubleshooting: 'If git status says "not a git repository", verify your terminal is inside your game folder.',
      keywords: ['git status', 'changed files', 'git diff', 'review changes'],
      related: ['Q104', 'Q105', 'Q118']
    },
    {
      id: 'Q104',
      category: 'git-commit-push',
      qEn: 'How do I stage my game files?',
      qTa: 'என்னுடைய game files-ஐ எவ்வாறு stage செய்வது?',
      aEn: 'Use git add with the exact files you want to include—for example index.html, style.css, script.js, and any extra game assets folder like assets/.',
      aTa: 'நீங்கள் commit செய்ய விரும்பும் files-ஐ git add மூலம் stage செய்யுங்கள் (எ.கா. index.html, style.css, script.js மற்றும் images/audio இருந்தால் assets/).',
      steps: [
        'Run git status first to see exact filenames.',
        'Stage your core game files using the command below.',
        'If you added images, audio, or README.md, stage them explicitly too.',
        'Confirm staged files using git diff --cached or git status.'
      ],
      commands: [
        { label: 'Stage intended project files', cmd: 'git add index.html style.css script.js', note: 'Add additional files/folders explicitly as needed' },
        { label: 'Stage assets folder (if added)', cmd: 'git add assets/ README.md', note: 'Only if those files exist in your project' },
        { label: 'Review staged changes', cmd: 'git diff --cached', note: 'Verify exact content before committing' }
      ],
      expectedOutput: 'Files turn green under "Changes to be committed" in git status.',
      commonMistakes: 'Forgetting to stage assets/ so images and sounds break on GitHub.',
      troubleshooting: 'Check spelling and case of filenames if Git says "pathspec did not match".',
      keywords: ['git add', 'stage files', 'stage assets', 'add files'],
      related: ['Q103', 'Q105', 'Q079']
    },
    {
      id: 'Q105',
      category: 'git-commit-push',
      qEn: 'How do I create my first commit?',
      qTa: 'என்னுடைய முதல் Git commit-ஐ எவ்வாறு உருவாக்குவது?',
      aEn: 'After verifying your Git identity (user.name & user.email) and staging your game files, run git commit -m with a clear message describing your phase.',
      aTa: 'உங்கள் Git identity (user.name, user.email) அமைத்து files-ஐ stage செய்த பின், தெளிவான message உடன் git commit -m run செய்யுங்கள்.',
      steps: [
        'Stage your intended files (git add index.html style.css script.js).',
        'Double-check with git diff --cached.',
        'Run git commit -m "Phase 01 - Initialize game project".'
      ],
      commands: [
        { label: 'Create your first commit', cmd: 'git commit -m "Phase 01 - Initialize game project"', note: 'Use a clear description of what you built' }
      ],
      expectedOutput: '[main (root-commit) abc1234] Phase 01 - Initialize game project.',
      commonMistakes: 'Forgetting quotes around the commit message or forgetting -m.',
      troubleshooting: 'If you see "Author identity unknown", see FAQ Q112.',
      keywords: ['first commit', 'git commit', 'commit message'],
      related: ['Q104', 'Q106', 'Q112']
    },
    {
      id: 'Q106',
      category: 'git-commit-push',
      qEn: 'How do I push my game to GitHub?',
      qTa: 'என்னுடைய game-ஐ GitHub-க்கு எவ்வாறு push செய்வது?',
      aEn: 'For the very first push on a new main branch, run git push -u origin main. That uploads your commit AND links your local main branch to GitHub. For every push after that, simply run git push.',
      aTa: 'புதிய main branch-ஐ முதல் முறை push செய்ய git push -u origin main run செய்யுங்கள். அடுத்தடுத்த அனைத்து push-க்கும் வெறும் git push போதும்.',
      steps: [
        'Confirm your remote is connected using git remote -v.',
        'Confirm you already created a commit using git log --oneline.',
        'Run git push -u origin main for your first push.',
        'Complete GitHub authentication in the browser or credential prompt if asked.',
        'For future phases, run git push.'
      ],
      commands: [
        { label: 'First push for a new main branch', cmd: 'git push -u origin main', note: 'Links local main branch to origin/main' },
        { label: 'Subsequent pushes', cmd: 'git push', note: 'Use after every later commit' }
      ],
      expectedOutput: 'Branch "main" set up to track "origin/main" (or new commit range pushed cleanly).',
      commonMistakes: 'Running git push before creating any commit or before connecting origin.',
      troubleshooting: 'If push fails, check FAQs Q114, Q116, Q117, or Q119.',
      keywords: ['git push', 'push to github', 'push agala', 'first push', 'origin main'],
      related: ['Q105', 'Q107', 'Q108', 'Q119']
    },
    {
      id: 'Q107',
      category: 'git-commit-push',
      qEn: 'How do I push changes after each development phase?',
      qTa: 'ஒவ்வொரு development phase முடிந்ததும் எவ்வாறு push செய்வது?',
      aEn: 'Repeat the clean 4-step workflow after completing and testing each meaningful phase (never create fake or empty commits!).',
      aTa: 'ஒவ்வொரு phase-ஐயும் முடித்து test செய்த பின் இந்த 4 எளிய படிகளைச் செய்யுங்கள் (போலி அல்லது empty commits செய்ய வேண்டாம்!).',
      steps: [
        'Run git status to review modified files.',
        'Stage intended files with git add.',
        'Commit with a clear phase message (e.g., "Phase 05 - Add keyboard controls").',
        'Upload to GitHub with git push.'
      ],
      commands: [
        { label: 'Standard phase workflow', cmd: 'git status\ngit add index.html style.css script.js\ngit commit -m "Phase 05 - Add keyboard controls"\ngit push', note: 'Stage any new asset files too' }
      ],
      expectedOutput: 'Clear, honest commit history showing your real progress through Prompts 01–20.',
      commonMistakes: 'Waiting until the end of the entire event to make only 1 giant push.',
      troubleshooting: 'Small verified commits protect your work and make debugging much easier.',
      keywords: ['phase push', 'workflow', 'subsequent push', 'regular commits'],
      related: ['Q103', 'Q104', 'Q106', 'Q108']
    },
    {
      id: 'Q108',
      category: 'git-commit-push',
      qEn: 'How do I verify whether my push was successful?',
      qTa: 'என்னுடைய push வெற்றிகரமாக முடிந்ததா என்று எவ்வாறு சரிபார்ப்பது?',
      aEn: 'Open your GitHub repository page in Chrome or Edge, confirm the correct branch (main) is selected, refresh the page (F5), and check that your latest commit message and files appear at the top.',
      aTa: 'Browser-ல் உங்கள் GitHub repository பக்கத்தைத் திறந்து, main branch தேர்வு ஆகியுள்ளதா என்று பார்த்து, F5 refresh செய்யுங்கள். உங்கள் கடைசி commit message மற்றும் files மேலே தெரிய வேண்டும்.',
      steps: [
        'Check terminal output for zero error messages.',
        'Open your repository URL on https://github.com/.',
        'Verify the branch dropdown says main.',
        'Refresh the page and verify your latest commit message and timestamp.'
      ],
      commands: [
        { label: 'Confirm local history', cmd: 'git log --oneline -n 5', note: 'Compare the top commit message with GitHub' }
      ],
      expectedOutput: 'The exact commit hash/message from your terminal is visible online on GitHub.',
      commonMistakes: 'Looking at the wrong repository or wrong branch on GitHub.',
      troubleshooting: 'If GitHub shows your commit but GameHub does not yet, see FAQ Q120.',
      keywords: ['verify push', 'check github', 'push success', 'commit visible'],
      related: ['Q106', 'Q109', 'Q120']
    },
    {
      id: 'Q109',
      category: 'git-commit-push',
      qEn: 'How do I check my GitHub commit history?',
      qTa: 'GitHub commit history-ஐ எவ்வாறு பார்ப்பது?',
      aEn: 'Run git log --oneline locally in your terminal, or click the "Commits" icon (clock/commit count) on your GitHub repository webpage.',
      aTa: 'Terminal-ல் git log --oneline run செய்யுங்கள், அல்லது GitHub repository பக்கத்தில் "Commits" link-ஐ click செய்யுங்கள்.',
      steps: [
        'In terminal, run git log --oneline to see one line per commit.',
        'On GitHub, click the Commits link above the file list to inspect every commit online.'
      ],
      commands: [
        { label: 'Check commit history', cmd: 'git log --oneline', note: 'Shows short commit hash and message for each commit' }
      ],
      expectedOutput: 'A clean chronological list of your real phase commits.',
      commonMistakes: 'Using fake or empty commits to pad history—never do this.',
      troubleshooting: 'Press q to exit git log if it opens a scrollable pager.',
      keywords: ['commit history', 'git log', 'view commits', 'oneline'],
      related: ['Q101', 'Q108', 'Q120']
    },
    {
      id: 'Q110',
      category: 'git-commit-push',
      qEn: 'Does completing an AI prompt automatically create a commit?',
      qTa: 'ஒரு AI prompt முடிந்ததும் Git commit தானாகவே உருவாகுமா?',
      aEn: 'No. Google Antigravity edits your local files, but YOU must run git status, git add, git commit, and git push after testing your game to record commits on GitHub.',
      aTa: 'இல்லை. Google Antigravity உங்கள் local files-ஐ மட்டுமே மாற்றும். Test செய்த பிறகு நீங்கள்தான் git status, git add, git commit மற்றும் git push செய்ய வேண்டும்.',
      steps: [
        'Wait for the AI prompt to finish.',
        'Test the updated game in Chrome/Edge.',
        'Run git status, git add, git commit, and git push manually in the terminal.'
      ],
      commands: [],
      expectedOutput: 'Your verified work is deliberately committed and pushed by you.',
      commonMistakes: 'Finishing 10 prompts without ever committing or pushing to GitHub.',
      troubleshooting: 'Commit and push regularly after every verified phase.',
      keywords: ['auto commit', 'automatic commit', 'ai commit', 'commit varala'],
      related: ['Q102', 'Q107', 'Q120']
    },

    // ================= CATEGORY 12: COMMON GIT & GITHUB ERRORS (Q111–Q120) =================
    {
      id: 'Q111',
      category: 'git-errors',
      qEn: 'How do I fix "git is not recognized"?',
      qTa: '"git is not recognized" error வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: \'git\' is not recognized as an internal or external command.\nMeaning: Windows/your terminal cannot find Git.\nPossible causes: Git is not installed yet, or Antigravity was already open before Git was installed.\nWhen to contact coordinator: If installation is blocked on a lab PC.',
      aTa: 'Error: \'git\' is not recognized...\nபொருள்: Terminal-க்கு Git எங்கே உள்ளது என்று தெரியவில்லை.\nகாரணம்: Git install ஆகவில்லை அல்லது Git install செய்த பின் Antigravity restart செய்யவில்லை.',
      steps: [
        'First close ALL Antigravity/terminal windows completely and reopen them.',
        'Run git --version again.',
        'If it still fails, download and install Git from https://git-scm.com/downloads using default options.',
        'Restart Antigravity after installation finishes and verify git --version.'
      ],
      commands: [
        { label: 'Verify after restart', cmd: 'git --version', note: 'Should print git version 2.x.x' }
      ],
      expectedOutput: 'Terminal prints git version 2.x.x cleanly.',
      commonMistakes: 'Testing git --version in the same old terminal tab without restarting Antigravity.',
      troubleshooting: 'If you lack install permissions on a lab PC, ask the lab administrator.',
      keywords: ['git is not recognized', 'git not found', 'command not found', 'error'],
      related: ['Q024', 'Q025', 'Q030']
    },
    {
      id: 'Q112',
      category: 'git-errors',
      qEn: 'How do I fix "Author identity unknown"?',
      qTa: '"Author identity unknown" error வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: Author identity unknown / Please tell me who you are.\nMeaning: Git does not know what name and email to attach to your commit.\nPossible causes: Local user.name and user.email were not configured inside this repository yet.\nWhen to contact coordinator: If config commands fail inside a read-only folder.',
      aTa: 'Error: Author identity unknown.\nபொருள்: Commit-ல் இணைக்க வேண்டிய உங்கள் பெயர் மற்றும் email Git-க்கு தெரியவில்லை.\nகாரணம்: இந்த repository-ல் user.name மற்றும் user.email இன்னும் configure செய்யப்படவில்லை.',
      steps: [
        'Make sure your terminal is inside your game repository folder.',
        'Set your local name and email using the commands below.',
        'Verify both values print back properly.',
        'Run your git commit command again.'
      ],
      commands: [
        { label: 'Configure local author identity', cmd: 'git config --local user.name "Your Name"\ngit config --local user.email "your-email@example.com"', note: 'Replace with your own name and GitHub email' },
        { label: 'Verify both values', cmd: 'git config --local user.name\ngit config --local user.email', note: 'Both lines should print your details' }
      ],
      expectedOutput: 'Your git commit succeeds cleanly without asking who you are.',
      commonMistakes: 'Running only user.name and forgetting user.email (or using --global on a shared lab PC).',
      troubleshooting: 'Remember: author identity is separate from GitHub login authentication.',
      keywords: ['author identity unknown', 'please tell me who you are', 'commit error', 'user.email'],
      related: ['Q044', 'Q045', 'Q047', 'Q105']
    },
    {
      id: 'Q113',
      category: 'git-errors',
      qEn: 'How do I fix "remote origin already exists"?',
      qTa: '"remote origin already exists" error வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: error: remote origin already exists.\nMeaning: This repository already has a remote URL saved under the name origin.\nPossible causes: You ran git remote add origin twice, or you cloned the repo (which sets origin automatically).\nWhen to contact coordinator: If you are unsure which URL belongs to your game.',
      aTa: 'Error: remote origin already exists.\nபொருள்: origin என்ற பெயரில் ஏற்கனவே ஒரு GitHub URL connect ஆகியுள்ளது.\nகாரணம்: git remote add origin இருமுறை run செய்தது அல்லது repo ஏற்கனவே clone செய்யப்பட்டது.',
      steps: [
        'First check the currently saved URL using git remote -v.',
        'If the URL is ALREADY your correct GitHub repository, do nothing—you are already connected!',
        'If the URL is wrong (typo), update it safely with git remote set-url origin.'
      ],
      commands: [
        { label: 'Check current remote URL', cmd: 'git remote -v', note: 'Look carefully at username and repo name' },
        { label: 'Update ONLY if the URL is wrong', cmd: 'git remote set-url origin https://github.com/USERNAME/REPOSITORY.git', note: 'Replace with your exact GitHub URL' }
      ],
      expectedOutput: 'git remote -v displays your single exact GitHub repository URL.',
      commonMistakes: 'Overwriting a teammate’s valid repository URL by mistake.',
      troubleshooting: 'Always verify the URL in your browser before using set-url.',
      keywords: ['remote origin already exists', 'origin exists', 'remote error', 'set-url'],
      related: ['Q049', 'Q050', 'Q114']
    },
    {
      id: 'Q114',
      category: 'git-errors',
      qEn: 'How do I fix "Repository not found"?',
      qTa: '"Repository not found" error வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: fatal: repository \'...\' not found.\nMeaning: GitHub could not find that repo URL OR the signed-in account lacks access to it.\nPossible causes: Typo in username/repo name, repo was not created yet, or it is a Private repo accessed by the wrong GitHub account.\nWhen to contact coordinator: If a shared computer is authenticated as a different student.',
      aTa: 'Error: Repository not found.\nபொருள்: அந்த GitHub repository URL இல்லை அல்லது இப்போது login ஆகியுள்ள account-க்கு அதைப் பார்க்க அனுமதி இல்லை.\nகாரணம்: URL-ல் typo, repo இன்னும் create ஆகவில்லை, அல்லது Private repo.',
      steps: [
        'Run git remote -v and compare every character against your browser URL on github.com.',
        'Confirm the repository exists while signed in to your own GitHub account.',
        'If the URL has a typo, fix it with git remote set-url origin <exact-url>.',
        'If it is a collaborator/private repo, verify your GitHub account has access.'
      ],
      commands: [
        { label: 'Inspect remote URL', cmd: 'git remote -v', note: 'Check exact spelling and capitalization' }
      ],
      expectedOutput: 'git push finds your repository cleanly and proceeds.',
      commonMistakes: 'Using USERNAME/REPOSITORY literally or forgetting you changed the repo name on GitHub.',
      troubleshooting: 'On shared PCs, cached GitHub credentials may belong to another user—ask your coordinator before clearing them.',
      keywords: ['repository not found', 'repo not found', 'fatal repository'],
      related: ['Q050', 'Q113', 'Q116']
    },
    {
      id: 'Q115',
      category: 'git-errors',
      qEn: 'How do I fix "Permission denied"?',
      qTa: '"Permission denied" error வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: Permission to USER/REPO.git denied to OTHER_USER (or 403).\nMeaning: The GitHub account authenticated on this computer does not have write permission to that repository.\nPossible causes: Wrong account signed in on a shared PC, or you were not added as a collaborator on your teammate’s repo.\nWhen to contact coordinator: If cached credentials on a lab PC belong to another student.',
      aTa: 'Error: Permission denied / 403.\nபொருள்: இப்போது login ஆகியுள்ள GitHub கணக்கிற்கு இந்த repository-ல் push செய்யும் அனுமதி இல்லை.\nகாரணம்: தவறான account login ஆகியிருக்கிறது அல்லது நீங்கள் collaborator-ஆக சேர்க்கப்படவில்லை.',
      steps: [
        'Check who owns the repository shown in git remote -v.',
        'If it is a teammate’s repository, ask the owner to add your GitHub username as a Collaborator (Q135) and accept the email invite.',
        'Confirm you are authenticated to GitHub as YOUR own account.',
        'Never share passwords or tokens with teammates.'
      ],
      commands: [
        { label: 'Verify target repository', cmd: 'git remote -v', note: 'Confirm the owner/repo matches the invited repository' }
      ],
      expectedOutput: 'Push succeeds under your own authorized GitHub account.',
      commonMistakes: 'Sharing passwords instead of using GitHub Collaborators.',
      troubleshooting: 'Ask a technical coordinator if you need help signing out a previous student’s cached Windows/macOS Git credentials.',
      keywords: ['permission denied', '403', 'denied', 'push denied'],
      related: ['Q116', 'Q135']
    },
    {
      id: 'Q116',
      category: 'git-errors',
      qEn: 'How do I fix GitHub authentication failure?',
      qTa: 'GitHub authentication failure வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: fatal: Authentication failed / Support for password authentication was removed.\nMeaning: GitHub rejected the login credentials (GitHub no longer accepts regular account passwords in the terminal).\nPossible causes: Browser sign-in was cancelled, expired session, or typing a normal password instead of completing browser login / Git Credential Manager.\nWhen to contact coordinator: If sign-in prompts are blocked on a lab network.',
      aTa: 'Error: Authentication failed / password authentication removed.\nபொருள்: GitHub உங்கள் login-ஐ ஏற்கவில்லை (terminal-ல் சாதாரண password இனி வேலை செய்யாது).\nகாரணம்: Browser login cancel ஆகியிருக்கலாம் அல்லது expired credential.',
      steps: [
        'Run git push -u origin main and watch for a GitHub browser sign-in popup (Git Credential Manager).',
        'Choose "Sign in with your browser" and approve access using YOUR GitHub account.',
        'Check that your internet connection is active and your GitHub email is verified.'
      ],
      commands: [
        { label: 'Retry push to trigger browser sign-in', cmd: 'git push', note: 'Complete the official browser sign-in prompt if shown' }
      ],
      expectedOutput: 'GitHub authenticates securely and uploads your commits.',
      commonMistakes: 'Typing your regular GitHub website password into a terminal password prompt.',
      troubleshooting: 'Never paste personal access tokens into shared chats or commit them to files.',
      keywords: ['authentication failed', 'password removed', 'github login error', 'push agala'],
      related: ['Q035', 'Q115', 'Q106']
    },
    {
      id: 'Q117',
      category: 'git-errors',
      qEn: 'How do I fix "src refspec main does not match any"?',
      qTa: '"src refspec main does not match any" error வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: error: src refspec main does not match any.\nMeaning: You tried to push branch main, but there are NO commits yet (or your local branch is named master instead of main).\nPossible causes: You skipped git add / git commit, or initialized with an older branch name.\nWhen to contact coordinator: If you are unsure which branch has your work.',
      aTa: 'Error: src refspec main does not match any.\nபொருள்: main branch-ல் இன்னும் எந்த commit-ம் இல்லை (அல்லது local branch பெயர் master என இருக்கலாம்).',
      steps: [
        'Check your branch and status using git status.',
        'Check if any commits exist with git log --oneline.',
        'If there are no commits yet, stage your files and make your first commit.',
        'If your branch name is master, rename it cleanly with git branch -M main.',
        'Then run git push -u origin main.'
      ],
      commands: [
        { label: 'Check status & branch', cmd: 'git status', note: 'Shows current branch name and uncommitted files' },
        { label: 'Stage, commit & push', cmd: 'git add index.html style.css script.js\ngit commit -m "Phase 01 - Initialize game project"\ngit push -u origin main', note: 'Ensures main has a real commit before pushing' }
      ],
      expectedOutput: 'Branch main pushes cleanly to origin/main.',
      commonMistakes: 'Running git push right after git init without committing any files first.',
      troubleshooting: 'Confirm your first commit appears in git log --oneline before pushing.',
      keywords: ['src refspec main', 'does not match any', 'no commits', 'master main'],
      related: ['Q048', 'Q105', 'Q106']
    },
    {
      id: 'Q118',
      category: 'git-errors',
      qEn: 'Why does Git show "nothing to commit"?',
      qTa: 'Git ஏன் "nothing to commit, working tree clean" என்று காட்டுகிறது?',
      aEn: 'Exact message: nothing to commit, working tree clean.\nMeaning: Git detects zero unsaved/uncommitted changes in the folder it is checking.\nPossible causes: You already committed your changes, you forgot to save files (Ctrl+S) in Antigravity, or your terminal is opened in the wrong folder.\nWhen to contact coordinator: If files visibly changed in Antigravity but Git still ignores them.',
      aTa: 'Message: nothing to commit, working tree clean.\nபொருள்: இந்த folder-ல் commit செய்ய புதிய மாற்றங்கள் எதுவும் இல்லை.\nகாரணம்: ஏற்கனவே commit செய்துவிட்டீர்கள், Ctrl+S அழுத்த மறந்தீர்கள், அல்லது terminal தவறான folder-ல் உள்ளது.',
      steps: [
        'Press File → Save All (Ctrl+S) in Antigravity.',
        'Check your terminal folder path matches the folder where Antigravity edited files.',
        'Run git log --oneline -n 3 to see if your latest changes were already committed.',
        'If already committed, simply run git push to upload them to GitHub.'
      ],
      commands: [
        { label: 'Check recent commits & status', cmd: 'git status\ngit log --oneline -n 3', note: 'Confirm whether changes are already committed' }
      ],
      expectedOutput: 'You either spot the unsaved file/wrong folder or confirm everything is already safely committed.',
      commonMistakes: 'Making fake empty commits just to silence this message—never do that.',
      troubleshooting: 'Always save files first before running git status.',
      keywords: ['nothing to commit', 'working tree clean', 'commit varala', 'no changes'],
      related: ['Q103', 'Q104', 'Q106']
    },
    {
      id: 'Q119',
      category: 'git-errors',
      qEn: 'How do I fix a rejected Git push?',
      qTa: 'Git push rejected என்று வந்தால் எவ்வாறு சரி செய்வது?',
      aEn: 'Exact error: ! [rejected] main -> main (fetch first / non-fast-forward).\nMeaning: GitHub already has a commit (such as a README or a teammate’s commit) that your local computer does not have yet.\nPossible causes: Checking "Add a README" when creating the repo, or a teammate pushed new changes.\nSAFETY: Never force push or delete Git history!',
      aTa: 'Error: [rejected] main -> main (non-fast-forward).\nபொருள்: உங்கள் local computer-ல் இல்லாத ஒரு commit (எ.கா. README அல்லது teammate commit) ஏற்கனவே GitHub-ல் உள்ளது.\nபாதுகாப்பு: எப்போதும் force push செய்யவோ Git history-ஐ delete செய்யவோ கூடாது!',
      steps: [
        'Run git status to make sure your local work is committed first.',
        'Safely pull the remote changes using git pull --rebase origin main (or ask your mentor before merging if there are conflicts).',
        'If a conflict happens, DO NOT delete files—ask your mentor or coordinator to review the marked lines with you.',
        'After the pull finishes cleanly, run git push.'
      ],
      commands: [
        { label: 'Safely fetch and replay your commits', cmd: 'git pull --rebase origin main', note: 'Never use force push' },
        { label: 'Push after clean pull', cmd: 'git push', note: 'Uploads combined history safely' }
      ],
      expectedOutput: 'Both GitHub’s existing commits and your new commits are preserved cleanly.',
      commonMistakes: 'Using git push --force and accidentally wiping out a teammate’s work.',
      troubleshooting: 'If you see CONFLICT messages, stop immediately and call your faculty mentor or technical coordinator.',
      keywords: ['rejected', 'non-fast-forward', 'fetch first', 'push agala', 'pull'],
      related: ['Q037', 'Q106', 'Q134']
    },
    {
      id: 'Q120',
      category: 'git-errors',
      qEn: 'What should I do if my commits are not visible on GameHub?',
      qTa: 'என்னுடைய commits GitHub-ல் உள்ளன, ஆனால் GameHub-ல் தெரியவில்லை என்றால் என்ன செய்வது?',
      aEn: 'Exact situation: You see your commits on GitHub, but GameHub still shows old or zero commit counts.\nPossible causes: Repo not yet connected to the exact Game ID inside GameHub, wrong branch, sync delay, or Private repo access not granted.\nWhen to contact coordinator: If commits stay missing after confirming connection and refreshing.',
      aTa: 'GitHub-ல் commits தெரிகிறது, ஆனால் GameHub-ல் தெரியவில்லை என்றால்: repo சரியான Game ID-க்கு connect ஆகியுள்ளதா, சரியான branch-ஆ, அல்லது sync ஆகியுள்ளதா என்று சரிபாருங்கள்.',
      steps: [
        'Verify your commits appear online on your GitHub repository page (on branch main).',
        'In GameHub → Team Workspace → GitHub Repository tab, confirm the exact repository is linked to your matching Game ID.',
        'Click the Sync/Refresh button if available in the GitHub tab and wait a few moments.',
        'Verify your commit author email matches your verified GitHub email.'
      ],
      commands: [
        { label: 'Verify branch & remote', cmd: 'git remote -v\ngit log --oneline -n 3', note: 'Confirm repo URL and latest commit' }
      ],
      expectedOutput: 'GameHub reflects your connected repository and latest commit count.',
      commonMistakes: 'Connecting a repository to the wrong Game ID or forgetting to run git push.',
      troubleshooting: 'Contact your faculty mentor or technical coordinator with your Team ID, Game ID, and GitHub repo URL if sync still does not update.',
      keywords: ['commits not visible', 'gamehub sync', 'commit varala', 'zero commits', 'analytics'],
      related: ['Q019', 'Q040', 'Q108']
    }
  ]
});
