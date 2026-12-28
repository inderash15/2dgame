'use strict';

window.FAQ_DATA_PARTS = window.FAQ_DATA_PARTS || [];

window.FAQ_DATA_PARTS.push({
  categories: [
    {
      id: 'github-account',
      number: 4,
      icon: 'github',
      nameEn: 'GitHub Account & Repository Creation',
      nameTa: 'GitHub கணக்கு & Repository உருவாக்கம்',
      descEn: 'Create and verify your GitHub account, choose visibility, and name repositories properly.',
      descTa: 'GitHub கணக்கு உருவாக்கி verify செய்து, புதிய repository தொடங்குவது எப்படி.'
    },
    {
      id: 'git-config',
      number: 5,
      icon: 'terminal',
      nameEn: 'Git Configuration & Connection',
      nameTa: 'Git அமைப்பு & GitHub இணைப்பு',
      descEn: 'Configure Git identity safely (especially on shared PCs) and connect your project to GitHub.',
      descTa: 'Git identity அமைப்பது, local/clone செய்வது மற்றும் GitHub இணைப்பை சரிபார்ப்பது.'
    },
    {
      id: 'antigravity-workspace',
      number: 6,
      icon: 'sparkles',
      nameEn: 'Antigravity Login & Workspace',
      nameTa: 'Antigravity உள்நுழைவு & Workspace',
      descEn: 'Sign in, open your project folder, use the AI Agent window, review changes, and save safely.',
      descTa: 'Sign in செய்வது, folder திறப்பது, AI Agent window, மாற்றங்களைச் சரிபார்த்து சேமிப்பது.'
    }
  ],
  items: [
    // ================= CATEGORY 4: GITHUB ACCOUNT & REPO (Q031–Q040) =================
    {
      id: 'Q031',
      category: 'github-account',
      qEn: 'What is GitHub?',
      qTa: 'GitHub என்றால் என்ன?',
      aEn: 'GitHub is an online cloud platform that stores your Git repositories securely. It lets you back up your game code, share it with your team and faculty mentors, and submit your repository link in GameHub for evaluation.',
      aTa: 'GitHub என்பது உங்கள் Git repositories-ஐ online-ல் பாதுகாப்பாகச் சேமிக்கும் ஒரு cloud platform. இதன் மூலம் உங்கள் code-ஐ backup எடுக்கவும், team மற்றும் mentor-உடன் பகிரவும், GameHub-ல் submit செய்யவும் முடியும்.',
      steps: [
        'Open https://github.com/ in your browser.',
        'Sign in or create a free account.',
        'Create one repository for each game you develop.'
      ],
      commands: [],
      expectedOutput: 'Your personal GitHub dashboard where you can create and view repositories.',
      commonMistakes: 'Thinking GitHub automatically runs your code on your laptop without pushing from Git.',
      troubleshooting: 'Remember: edit locally in Antigravity, commit with Git, then push to GitHub.',
      keywords: ['github', 'what is github', 'cloud', 'code hosting'],
      related: ['Q032', 'Q033', 'Q036']
    },
    {
      id: 'Q032',
      category: 'github-account',
      qEn: 'What is the difference between Git and GitHub?',
      qTa: 'Git மற்றும் GitHub-க்கு என்ன வித்தியாசம்?',
      aEn: 'Git is the tool installed on your computer that tracks file changes and creates commits locally. GitHub is the website/cloud service where you upload (push) those commits so they are backed up online and visible to GameHub and evaluators.',
      aTa: 'Git என்பது உங்கள் computer-ல் உள்ள tool; இது file மாற்றங்களைப் பதிவு செய்து commits உருவாக்கும். GitHub என்பது அந்த commits-ஐ online-ல் upload (push) செய்து சேமிக்கும் இணையதளம்.',
      steps: [
        'Use Git commands in your terminal to track and commit changes locally.',
        'Use git push to upload your commits to GitHub online.'
      ],
      commands: [],
      expectedOutput: 'Clear understanding that Git works locally and GitHub stores copies online.',
      commonMistakes: 'Confusing Git author configuration (user.name/user.email) with your GitHub website login.',
      troubleshooting: 'See FAQ Q044 and Q045 for configuring your Git author identity.',
      keywords: ['git vs github', 'difference', 'compare git github'],
      related: ['Q023', 'Q031', 'Q044']
    },
    {
      id: 'Q033',
      category: 'github-account',
      qEn: 'How do I create a GitHub account?',
      qTa: 'GitHub கணக்கு (account) எவ்வாறு உருவாக்குவது?',
      aEn: 'Go to https://github.com/signup, enter a valid email you can access right now, create a strong password, choose a clean username, and complete email verification.',
      aTa: 'https://github.com/signup சென்று, இப்போது திறக்கக்கூடிய email முகவரி, வலுவான password மற்றும் username கொடுத்து email verification முடியுங்கள்.',
      steps: [
        'Open https://github.com/signup in Chrome or Edge.',
        'Enter your email address and click Continue.',
        'Create a strong password and choose a simple professional username.',
        'Complete the verification step if prompted.',
        'Open your email inbox and enter the verification code from GitHub.'
      ],
      commands: [],
      expectedOutput: 'An active, verified GitHub account ready to create repositories.',
      commonMistakes: 'Using a typo email address so the verification code never arrives.',
      troubleshooting: 'Check your Spam/Junk folder if the verification email does not appear within 2 minutes.',
      keywords: ['create github', 'signup', 'new account', 'register github'],
      related: ['Q034', 'Q035', 'Q037']
    },
    {
      id: 'Q034',
      category: 'github-account',
      qEn: 'Can I use my personal GitHub account?',
      qTa: 'என்னுடைய சொந்த GitHub கணக்கைப் பயன்படுத்தலாமா?',
      aEn: 'Yes, you can use your existing personal GitHub account unless your department specifies otherwise. Make sure you know your login credentials and have verified your email address.',
      aTa: 'ஆம், உங்கள் department வேறு அறிவுறுத்தல் தராத வரை உங்கள் சொந்த GitHub கணக்கைப் பயன்படுத்தலாம். Login credentials மற்றும் email verification சரியாக உள்ளதா என்று உறுதி செய்யுங்கள்.',
      steps: [
        'Sign in at https://github.com/login.',
        'Confirm your primary email is verified in Settings → Emails.',
        'Use a clean repository name for each allocated game.'
      ],
      commands: [],
      expectedOutput: 'Your personal GitHub account is ready for repository creation and commits.',
      commonMistakes: 'Creating duplicate GitHub accounts on the same email address.',
      troubleshooting: 'If you forgot your password, use GitHub’s official "Forgot password?" link.',
      keywords: ['personal github', 'existing account', 'own github'],
      related: ['Q033', 'Q035', 'Q037']
    },
    {
      id: 'Q035',
      category: 'github-account',
      qEn: 'How do I verify my GitHub email address?',
      qTa: 'GitHub email முகவரியை எவ்வாறு verify செய்வது?',
      aEn: 'Open your email inbox and click the verification link or enter the code sent by GitHub. You can check or resend the verification email anytime under GitHub Settings → Emails.',
      aTa: 'உங்கள் email inbox-ல் GitHub அனுப்பிய verification link அல்லது code-ஐப் பயன்படுத்துங்கள். மீண்டும் அனுப்ப GitHub Settings → Emails செல்லுங்கள்.',
      steps: [
        'Click your profile photo (top-right) on GitHub → Settings.',
        'Click "Emails" in the left menu.',
        'If your email says Unverified, click "Resend verification email".',
        'Open your email inbox (check Spam too) and confirm the link.'
      ],
      commands: [],
      expectedOutput: 'Your email shows as Verified in GitHub Settings.',
      commonMistakes: 'Using a different unverified email in Git config so commits do not link to your profile.',
      troubleshooting: 'Wait 1–2 minutes after resending and refresh your inbox.',
      keywords: ['verify email', 'github email', 'unverified', 'verification code'],
      related: ['Q033', 'Q045']
    },
    {
      id: 'Q036',
      category: 'github-account',
      qEn: 'What is a GitHub repository?',
      qTa: 'GitHub repository என்றால் என்ன?',
      aEn: 'A repository (or "repo") is like a dedicated online project folder on GitHub that holds all files for one game (HTML, CSS, JavaScript, assets, README) along with its full commit history.',
      aTa: 'Repository ("repo") என்பது ஒரு game-க்கான அனைத்து files-ம் (HTML, CSS, JavaScript, assets, README) மற்றும் அதன் commit history-ம் சேமிக்கப்படும் ஒரு online project folder ஆகும்.',
      steps: [
        'Think of 1 game = 1 dedicated repository.',
        'Open the repository page on GitHub to view your files, branches, and commits.'
      ],
      commands: [],
      expectedOutput: 'A clean online home for one complete 2D game.',
      commonMistakes: 'Uploading all 6 or 7 allocated games inside one single messy repository.',
      troubleshooting: 'Create a separate repository for each allocated game (see Q040).',
      keywords: ['repository', 'repo', 'what is repo', 'project folder'],
      related: ['Q037', 'Q039', 'Q040']
    },
    {
      id: 'Q037',
      category: 'github-account',
      qEn: 'How do I create a new repository?',
      qTa: 'புதிய GitHub repository எவ்வாறு உருவாக்குவது?',
      aEn: 'Sign in to GitHub, click the "+" icon (top-right) → "New repository", enter a clear name containing your Game ID, pick visibility, and click "Create repository". Leave it empty if you already started coding locally.',
      aTa: 'GitHub-ல் sign in செய்து, மேலே வலதுபுறம் "+" → "New repository" click செய்யுங்கள். Game ID உள்ள பெயர் கொடுத்து "Create repository" அழுத்துங்கள். Local-ல் ஏற்கனவே code தொடங்கியிருந்தால் README/gitignore சேர்க்காமல் empty repo உருவாக்குங்கள்.',
      steps: [
        'Open GitHub and click "+" → "New repository" (or visit https://github.com/new).',
        'Type your Repository name (e.g., G0062-desert-rally).',
        'Choose Public or Private as instructed by your faculty coordinator.',
        'Leave "Add a README file" unchecked if you already created files locally and plan to run git remote add origin.',
        'Click "Create repository" and note the HTTPS repository URL.'
      ],
      commands: [],
      expectedOutput: 'A new empty repository page showing its HTTPS URL (https://github.com/USERNAME/REPOSITORY.git).',
      commonMistakes: 'Checking "Add a README file" and then getting a rejected push when connecting a local project.',
      troubleshooting: 'If you already added a README on GitHub, either clone the repo or ask your mentor before pushing.',
      keywords: ['create repo', 'new repository', 'repo create', 'github new'],
      related: ['Q038', 'Q039', 'Q049', 'Q119']
    },
    {
      id: 'Q038',
      category: 'github-account',
      qEn: 'Should my repository be public or private?',
      qTa: 'என் repository public ஆக இருக்க வேண்டுமா அல்லது private ஆகவா?',
      aEn: 'Follow your faculty mentor’s or official event instruction. Public repositories are easy for evaluators to inspect directly, while private repositories can still be monitored when connected through the official GameHub GitHub App or after adding evaluators as collaborators.',
      aTa: 'உங்கள் Faculty Mentor அல்லது அதிகாரப்பூர்வ event அறிவிப்பைப் பின்பற்றுங்கள். Public repos-ஐ evaluators நேரடியாகப் பார்க்க எளிது; private repos-ஐ GameHub GitHub App மூலம் connect செய்தால் monitor செய்ய முடியும்.',
      steps: [
        'Check your team instruction sheet or ask your faculty mentor.',
        'If using a Private repo, connect it properly inside GameHub → GitHub Repository tab.'
      ],
      commands: [],
      expectedOutput: 'Your repository visibility matches the official event guidelines.',
      commonMistakes: 'Setting a repo to Private and forgetting to connect the GameHub GitHub App or collaborator access.',
      troubleshooting: 'You can change repository visibility later under GitHub Repo → Settings → Danger Zone (with care).',
      keywords: ['public', 'private', 'visibility', 'repo visibility'],
      related: ['Q037', 'Q114', 'Q135']
    },
    {
      id: 'Q039',
      category: 'github-account',
      qEn: 'How should I name my game repository?',
      qTa: 'என் game repository-க்கு என்ன பெயர் வைக்க வேண்டும்?',
      aEn: 'Use a clean, lowercase, hyphen-separated name that includes your Game ID and game title—for example g0062-desert-rally or T129-G0062-desert-rally. Avoid spaces and special characters.',
      aTa: 'உங்கள் Game ID மற்றும் game பெயர் உள்ள சுத்தமான பெயர் வையுங்கள் (உதாரணம்: g0062-desert-rally அல்லது T129-G0062-desert-rally). Spaces மற்றும் special symbols தவிர்க்கவும்.',
      steps: [
        'Check your exact Game ID and title in GameHub.',
        'Combine them using hyphens instead of spaces (e.g., t129-g0062-desert-rally).'
      ],
      commands: [],
      expectedOutput: 'An easy-to-identify repository name that evaluators can match immediately to your Game ID.',
      commonMistakes: 'Using generic names like "game1", "project", or "final".',
      troubleshooting: 'GitHub repo names must be unique inside your account; add your Team ID prefix if needed.',
      keywords: ['repo name', 'naming', 'game id', 'repository name'],
      related: ['Q016', 'Q037', 'Q040']
    },
    {
      id: 'Q040',
      category: 'github-account',
      qEn: 'Should I create separate repositories for different games?',
      qTa: 'வெவ்வேறு games-க்கு தனித்தனி repositories உருவாக்க வேண்டுமா?',
      aEn: 'Yes. GameHub maps one active GitHub repository per allocated Game ID. Creating a separate repository for each game keeps commits clean, prevents mixing files, and lets you connect every game properly.',
      aTa: 'ஆம். GameHub ஒவ்வொரு allocated Game ID-க்கும் ஒரு தனி GitHub repository-ஐ இணைக்கிறது. ஒவ்வொரு game-க்கும் தனி repo வைத்தால் files கலக்காமல் commit history சுத்தமாக இருக்கும்.',
      steps: [
        'Create one GitHub repository for each allocated game you are developing.',
        'Keep one matching local project folder for each repository.',
        'Connect each repository to its matching Game ID in GameHub.'
      ],
      commands: [],
      expectedOutput: 'Clean 1-to-1 mapping: 1 allocated Game ID ↔ 1 local folder ↔ 1 GitHub repository.',
      commonMistakes: 'Connecting the same repository URL to two different allocated games.',
      troubleshooting: 'GameHub enforces one unique repository per game inside a team.',
      keywords: ['separate repo', 'multiple games', 'one repo per game', 'multi repo'],
      related: ['Q029', 'Q036', 'Q039']
    },

    // ================= CATEGORY 5: GIT CONFIG & CONNECTION (Q041–Q050) =================
    {
      id: 'Q041',
      category: 'git-config',
      qEn: 'Where should I type Git commands?',
      qTa: 'Git commands-ஐ எங்கே type செய்ய வேண்டும்?',
      aEn: 'Type Git commands inside the built-in terminal of Google Antigravity (opened inside your project folder) or in Windows PowerShell / macOS Terminal after navigating to your project folder.',
      aTa: 'உங்கள் project folder திறந்திருக்கும் Google Antigravity-ன் built-in terminal-ல் (அல்லது Windows PowerShell / macOS Terminal-ல் அந்த folder-க்குள் சென்று) Git commands type செய்யுங்கள்.',
      steps: [
        'Open your game project folder in Antigravity.',
        'Open the integrated terminal (Terminal → New Terminal).',
        'Verify the prompt path ends with your game folder name before running Git commands.'
      ],
      commands: [],
      expectedOutput: 'Your terminal prompt points directly to your game project folder.',
      commonMistakes: 'Running Git commands inside C:\\Users\\YourName or Desktop instead of your game folder.',
      troubleshooting: 'Use cd folder-name (or reopen the folder in Antigravity) if the terminal path is wrong.',
      keywords: ['where to type', 'terminal', 'git commands', 'powershell', 'cmd'],
      related: ['Q042', 'Q048', 'Q053']
    },
    {
      id: 'Q042',
      category: 'git-config',
      qEn: 'How do I open the Antigravity terminal?',
      qTa: 'Antigravity terminal-ஐ எவ்வாறு திறப்பது?',
      aEn: 'Use the top menu Terminal → New Terminal, or press Ctrl + ` (the backtick key next to number 1) on Windows/Linux (Control + ` on macOS).',
      aTa: 'மேலே உள்ள menu-ல் Terminal → New Terminal click செய்யுங்கள், அல்லது keyboard-ல் Ctrl + ` (எண் 1-க்கு இடதுபுறம் உள்ள backtick key) அழுத்துங்கள்.',
      steps: [
        'Make sure your game project folder is open in Antigravity.',
        'Click Terminal → New Terminal from the menu bar.',
        'Wait for the shell prompt to appear at the bottom panel.'
      ],
      commands: [
        { label: 'Quick check inside terminal', cmd: 'git --version', note: 'Confirms Git works inside the terminal' }
      ],
      expectedOutput: 'A terminal panel opens at the bottom pointing to your project directory.',
      commonMistakes: 'Typing Git commands into the AI Agent chat box instead of the terminal panel.',
      troubleshooting: 'AI chat is for prompts; the bottom Terminal panel is for Git commands.',
      keywords: ['open terminal', 'antigravity terminal', 'shortcut', 'new terminal'],
      related: ['Q041', 'Q043', 'Q055']
    },
    {
      id: 'Q043',
      category: 'git-config',
      qEn: 'How do I check my Git version?',
      qTa: 'என்னுடைய Git version-ஐ எவ்வாறு பார்ப்பது?',
      aEn: 'Run git --version inside the terminal. Any modern Git 2.x version works smoothly for this event.',
      aTa: 'Terminal-ல் git --version என்று run செய்யுங்கள். எந்த புதிய Git 2.x version-ம் இந்த நிகழ்விற்குச் சரியாக வேலை செய்யும்.',
      steps: [
        'Open the Antigravity terminal.',
        'Type git --version and press Enter.'
      ],
      commands: [
        { label: 'Check Git installation', cmd: 'git --version', note: 'Must have a space before --version' }
      ],
      expectedOutput: 'git version 2.x.x (for example git version 2.45.2.windows.1).',
      commonMistakes: 'Forgetting the double dash (typing git version or git -version).',
      troubleshooting: 'If you get "git is not recognized", see FAQ Q111.',
      keywords: ['git version', 'check git', 'git --version'],
      related: ['Q024', 'Q025', 'Q111']
    },
    {
      id: 'Q044',
      category: 'git-config',
      qEn: 'How do I configure my Git username?',
      qTa: 'Git username-ஐ எவ்வாறு configure செய்வது?',
      aEn: 'Run git config --local user.name "Your Name" inside your repository folder. IMPORTANT: Git author configuration (who wrote the commit) and GitHub authentication (proving you can push to GitHub) are two separate processes.',
      aTa: 'உங்கள் repository folder-க்குள் git config --local user.name "Your Name" என்று run செய்யுங்கள். முக்கியம்: Git author configuration (commit எழுதியவர் பெயர்) மற்றும் GitHub authentication (push செய்ய login செய்வது) இரண்டும் தனித்தனி செயல்கள்.',
      steps: [
        'Open the terminal inside your initialized Git project folder.',
        'Run the command below replacing Your Name with your actual name.',
        'Confirm it saved with git config --local user.name.'
      ],
      commands: [
        { label: 'Set repository-specific Git name', cmd: 'git config --local user.name "Your Name"', note: 'Use your real name inside quotes' },
        { label: 'Verify saved name', cmd: 'git config --local user.name', note: 'Prints the exact configured name' }
      ],
      expectedOutput: 'Your name is printed back when you verify.',
      commonMistakes: 'Running --local before running git init (or outside a Git folder).',
      troubleshooting: 'If it says "not in a git repository", run git init -b main first (or cd into your cloned repo).',
      keywords: ['git username', 'user.name', 'git config', 'git config epdi', 'author name'],
      related: ['Q045', 'Q046', 'Q047', 'Q112']
    },
    {
      id: 'Q045',
      category: 'git-config',
      qEn: 'How do I configure my Git email?',
      qTa: 'Git email-ஐ எவ்வாறு configure செய்வது?',
      aEn: 'Run git config --local user.email "your-email@example.com" inside your repository folder using the email verified on your GitHub account. Remember: setting user.email does NOT log you in to GitHub—GitHub authentication happens separately when you push.',
      aTa: 'உங்கள் GitHub கணக்கில் verify செய்த email-ஐக் கொண்டு git config --local user.email "your-email@example.com" run செய்யுங்கள். இது commit author email மட்டுமே; GitHub login (authentication) என்பது push செய்யும்போது தனியாக நடக்கும்.',
      steps: [
        'Confirm your verified email address on GitHub → Settings → Emails.',
        'Run the command inside your project folder.',
        'Verify it prints back cleanly.'
      ],
      commands: [
        { label: 'Set repository-specific Git email', cmd: 'git config --local user.email "your-email@example.com"', note: 'Replace with your verified GitHub email' },
        { label: 'Verify saved email', cmd: 'git config --local user.email', note: 'Should match your GitHub email' }
      ],
      expectedOutput: 'Your email address is displayed accurately on verification.',
      commonMistakes: 'Leaving the example placeholder your-email@example.com instead of your real email.',
      troubleshooting: 'If you see "Author identity unknown" on commit, run both user.name and user.email commands (see Q112).',
      keywords: ['git email', 'user.email', 'git config', 'git config epdi', 'author email'],
      related: ['Q035', 'Q044', 'Q046', 'Q112']
    },
    {
      id: 'Q046',
      category: 'git-config',
      qEn: 'How do I verify my Git configuration?',
      qTa: 'Git configuration சரியாக உள்ளதா என்று எவ்வாறு சரிபார்ப்பது?',
      aEn: 'Run git config --local user.name and git config --local user.email to confirm your repository identity. Both should print your own name and email without blank lines.',
      aTa: 'git config --local user.name மற்றும் git config --local user.email run செய்து சரிபாருங்கள். இரண்டும் உங்கள் பெயர் மற்றும் email-ஐக் காட்ட வேண்டும்.',
      steps: [
        'Open the terminal inside your project folder.',
        'Run both verification commands below.'
      ],
      commands: [
        { label: 'Verify configuration', cmd: 'git config --local user.name\ngit config --local user.email', note: 'Both lines should print your own details' }
      ],
      expectedOutput: 'Your exact name on line 1 and your exact email on line 2.',
      commonMistakes: 'Checking global config on a shared computer and accidentally committing under the previous student’s name.',
      troubleshooting: 'Always prefer --local inside each game repository on shared computers.',
      keywords: ['verify git config', 'check config', 'user.name', 'user.email'],
      related: ['Q044', 'Q045', 'Q047']
    },
    {
      id: 'Q047',
      category: 'git-config',
      qEn: 'How do I configure Git on a shared laboratory computer?',
      qTa: 'Shared laboratory computer-ல் Git-ஐ எவ்வாறு பாதுகாப்பாக அமைப்பது?',
      aEn: 'Always use --local (NOT --global) inside your own repository folder so your name and email apply only to your project and do not affect other students. Sign out of GitHub and clear browser sessions before leaving.',
      aTa: 'Shared lab PC-ல் --global-க்கு பதிலாக எப்போதும் --local பயன்படுத்துங்கள். இதனால் உங்கள் பெயர்/email உங்கள் project folder-க்கு மட்டுமே பொருந்தும். கிளம்பும் முன் browser-ல் GitHub மற்றும் Gmail-லிருந்து sign out செய்யுங்கள்.',
      steps: [
        'Create or clone your repository folder first.',
        'cd into that folder and run git config --local user.name and user.email.',
        'Verify with git config --local user.name and git config --local user.email.',
        'Sign out of GitHub, Gmail, and Antigravity when you leave.'
      ],
      commands: [
        { label: 'Shared computer safe configuration', cmd: 'git config --local user.name "Your Name"\ngit config --local user.email "your-email@example.com"', note: 'Scoped only to this repository' }
      ],
      expectedOutput: 'Your commits carry only your identity without modifying the lab PC globally.',
      commonMistakes: 'Using git config --global on a shared computer.',
      troubleshooting: 'Git author config and GitHub login credentials are stored separately—ask the lab coordinator if cached credentials belong to another user.',
      keywords: ['shared computer', 'lab pc', 'git config local', 'college system'],
      related: ['Q006', 'Q044', 'Q045', 'Q150']
    },
    {
      id: 'Q048',
      category: 'git-config',
      qEn: 'How do I initialize Git inside my project folder?',
      qTa: 'என்னுடைய project folder-க்குள் Git-ஐ எவ்வாறு initialize செய்வது?',
      aEn: 'Only initialize Git if your folder is a BRAND-NEW local folder that was NOT cloned from GitHub. If you already cloned a repository with git clone, do NOT run git init inside it—it already has Git set up!',
      aTa: 'உங்கள் folder ஒரு புதிய local folder ஆக இருந்தால் மட்டுமே git init -b main run செய்யுங்கள். ஏற்கனவே GitHub-லிருந்து git clone செய்திருந்தால் மீண்டும் git init செய்யக் கூடாது.',
      steps: [
        'Check if your folder was already cloned (look for a hidden .git folder or run git status).',
        'If it is a new folder with no .git yet, run git init -b main.',
        'Now configure your local user.name and user.email.'
      ],
      commands: [
        { label: 'Initialize a new local repository', cmd: 'git init -b main', note: 'Use ONLY for a brand-new folder, NOT inside a cloned repo' },
        { label: 'Clone an existing repository instead', cmd: 'git clone https://github.com/USERNAME/REPOSITORY.git', note: 'Already includes Git & origin remote automatically' }
      ],
      expectedOutput: 'Initialized empty Git repository in .../.git/ (on branch main).',
      commonMistakes: 'Running git init inside an already-cloned repository or inside a parent folder containing multiple games.',
      troubleshooting: 'If you already see a .git folder, skip git init and check git remote -v.',
      keywords: ['git init', 'initialize git', 'new repo', 'git clone', 'main branch'],
      related: ['Q049', 'Q050', 'Q117']
    },
    {
      id: 'Q049',
      category: 'git-config',
      qEn: 'How do I connect my local project to GitHub?',
      qTa: 'என்னுடைய local project-ஐ GitHub உடன் எவ்வாறு connect செய்வது?',
      aEn: 'Copy your empty GitHub repository HTTPS URL and add it as a remote named origin using git remote add origin. (If you cloned the repository, origin is already connected!)',
      aTa: 'உங்கள் empty GitHub repository-ன் HTTPS URL-ஐப் பயன்படுத்தி git remote add origin மூலம் connect செய்யுங்கள். (git clone செய்திருந்தால் ஏற்கனவே connect ஆகியிருக்கும்!)',
      steps: [
        'Create an empty repository on GitHub (Q037).',
        'Copy its HTTPS URL (ends in .git).',
        'Run git remote add origin with your real URL inside your initialized local project folder.',
        'Verify using git remote -v.'
      ],
      commands: [
        { label: 'Connect an empty GitHub repository', cmd: 'git remote add origin https://github.com/USERNAME/REPOSITORY.git', note: 'Replace USERNAME and REPOSITORY with your own' },
        { label: 'Verify remote connection', cmd: 'git remote -v', note: 'Should show origin for both fetch and push' }
      ],
      expectedOutput: 'origin  https://github.com/USERNAME/REPOSITORY.git (fetch) and (push).',
      commonMistakes: 'Pasting the example USERNAME/REPOSITORY literally without replacing it.',
      troubleshooting: 'If it says "remote origin already exists", see FAQ Q113.',
      keywords: ['connect github', 'git connect', 'remote add origin', 'link repo', 'github connect epdi'],
      related: ['Q037', 'Q048', 'Q050', 'Q113']
    },
    {
      id: 'Q050',
      category: 'git-config',
      qEn: 'How do I check whether my repository is connected correctly?',
      qTa: 'என் repository சரியாக connect ஆகியுள்ளதா என்று எவ்வாறு சரிபார்ப்பது?',
      aEn: 'Run git remote -v inside your project folder. Confirm that the origin URL points to YOUR GitHub username and the exact repository name for this game.',
      aTa: 'உங்கள் project folder-க்குள் git remote -v run செய்யுங்கள். Origin URL உங்கள் GitHub username மற்றும் சரியான repository பெயரைக் காட்ட வேண்டும்.',
      steps: [
        'Open terminal inside your game project folder.',
        'Type git remote -v and press Enter.',
        'Verify both (fetch) and (push) lines show your exact GitHub repository URL.'
      ],
      commands: [
        { label: 'Verify remote connection', cmd: 'git remote -v', note: 'Checks fetch and push URLs' }
      ],
      expectedOutput: 'Two lines showing origin followed by https://github.com/YOURNAME/YOUR-REPO.git.',
      commonMistakes: 'Being connected to the wrong game’s repository URL.',
      troubleshooting: 'If nothing prints, run git remote add origin <your-url> (Q049).',
      keywords: ['git remote -v', 'check connection', 'verify remote', 'connected'],
      related: ['Q049', 'Q113', 'Q114']
    },

    // ================= CATEGORY 6: ANTIGRAVITY LOGIN & WORKSPACE (Q051–Q060) =================
    {
      id: 'Q051',
      category: 'antigravity-workspace',
      qEn: 'How do I sign in to Antigravity?',
      qTa: 'Google Antigravity-ல் எவ்வாறு sign in செய்வது?',
      aEn: 'Launch Google Antigravity, click "Sign In", complete the Google account sign-in in your browser window, and return to Antigravity once authentication succeeds.',
      aTa: 'Google Antigravity-ஐ open செய்து "Sign In" click செய்யுங்கள். Browser-ல் Google கணக்கு மூலம் sign in முடித்ததும் மீண்டும் Antigravity-க்குத் திரும்புங்கள்.',
      steps: [
        'Open Google Antigravity.',
        'Click Sign In with Google.',
        'Select your Google account in the browser window and approve the sign-in.',
        'Wait for Antigravity to confirm you are signed in.'
      ],
      commands: [],
      expectedOutput: 'Your profile/account is active inside Antigravity and the AI Agent is ready.',
      commonMistakes: 'Closing the browser tab before the redirect back to Antigravity finishes.',
      troubleshooting: 'Check internet connectivity and try signing in again if the browser tab timed out.',
      keywords: ['antigravity login', 'sign in antigravity', 'google sign in'],
      related: ['Q022', 'Q052', 'Q121']
    },
    {
      id: 'Q052',
      category: 'antigravity-workspace',
      qEn: 'Can I use my personal Google account?',
      qTa: 'Antigravity-க்கு சொந்த Google account பயன்படுத்தலாமா?',
      aEn: 'Yes, you can normally sign in with your personal Google account unless your institution instructs otherwise. Always sign out before leaving a shared lab computer.',
      aTa: 'ஆம், உங்கள் கல்லூரி வேறு அறிவுறுத்தல் தராத வரை சொந்த Google கணக்கைப் பயன்படுத்தலாம். Shared lab computer என்றால் கிளம்பும் முன் கட்டாயம் sign out செய்யுங்கள்.',
      steps: [
        'Sign in with your active Google account.',
        'Ensure you have access to your phone if 2-step verification is enabled.',
        'Sign out before leaving a shared lab computer.'
      ],
      commands: [],
      expectedOutput: 'Authenticated Antigravity session ready for your project.',
      commonMistakes: 'Leaving your Google account signed in on a lab computer.',
      troubleshooting: 'If your account hits a usage limit, see FAQ Q123.',
      keywords: ['personal google', 'gmail', 'antigravity account'],
      related: ['Q007', 'Q051', 'Q123']
    },
    {
      id: 'Q053',
      category: 'antigravity-workspace',
      qEn: 'How do I open my game project folder?',
      qTa: 'என்னுடைய game project folder-ஐ Antigravity-ல் எவ்வாறு திறப்பது?',
      aEn: 'Click File → Open Folder in Antigravity and select ONLY the single folder created for the game you are currently building.',
      aTa: 'Antigravity-ல் File → Open Folder click செய்து, நீங்கள் இப்போது உருவாக்கும் game-க்கான தனி folder-ஐ மட்டும் தேர்வு செய்யுங்கள்.',
      steps: [
        'Open Google Antigravity.',
        'Click File → Open Folder.',
        'Browse to your game folder (e.g., Documents/G0062-Desert-Rally) and click Select Folder.',
        'Confirm the left sidebar Explorer shows your game folder name.'
      ],
      commands: [],
      expectedOutput: 'Antigravity Explorer displays only your current game project files.',
      commonMistakes: 'Opening the entire Documents or Desktop folder instead of your specific game folder.',
      troubleshooting: 'If the wrong folder is open, use File → Open Folder again to switch cleanly.',
      keywords: ['open folder', 'open project', 'workspace folder'],
      related: ['Q029', 'Q054', 'Q058']
    },
    {
      id: 'Q054',
      category: 'antigravity-workspace',
      qEn: 'What is a workspace?',
      qTa: 'Workspace என்றால் என்ன?',
      aEn: 'A workspace is simply the active project folder opened in Antigravity. Everything the AI Agent reads, creates, or edits stays organized inside that workspace.',
      aTa: 'Workspace என்பது Antigravity-ல் நீங்கள் திறந்து வைத்திருக்கும் active project folder ஆகும். AI Agent உருவாக்கும் அல்லது மாற்றும் அனைத்து files-ம் அந்த workspace-க்குள் இருக்கும்.',
      steps: [
        'Open one game folder per workspace.',
        'Keep index.html, style.css, script.js, and assets/ inside that workspace.'
      ],
      commands: [],
      expectedOutput: 'Clear boundary for all code, assets, and Git commands for one game.',
      commonMistakes: 'Mixing files from two different games inside one workspace.',
      troubleshooting: 'Always confirm the folder name at the top of the Explorer panel.',
      keywords: ['workspace', 'what is workspace', 'project folder'],
      related: ['Q053', 'Q055', 'Q079']
    },
    {
      id: 'Q055',
      category: 'antigravity-workspace',
      qEn: 'Where is the AI Agent conversation window?',
      qTa: 'AI Agent conversation window எங்கே உள்ளது?',
      aEn: 'In Antigravity, the AI Agent panel is displayed on the side panel (usually right or left sidebar chat icon). Open it to type your Development Prompts one by one.',
      aTa: 'Antigravity-ல் AI Agent panel பக்கவாட்டு chat icon-ல் இருக்கும். அதை open செய்து உங்கள் Development Prompts-ஐ ஒவ்வொன்றாக type செய்யுங்கள்.',
      steps: [
        'Look for the Agent / Chat panel inside your Antigravity window.',
        'Start a new conversation if needed.',
        'Type your current step prompt clearly and press Enter / Send.'
      ],
      commands: [],
      expectedOutput: 'You see the message box where you can type Prompt 01–20 sequentially.',
      commonMistakes: 'Typing prompts into the bottom Terminal instead of the AI Agent chat box.',
      troubleshooting: 'Use the View menu or Agent icon to reopen the panel if you accidentally closed it.',
      keywords: ['agent window', 'chat panel', 'where is ai', 'prompt box'],
      related: ['Q056', 'Q057', 'Q064']
    },
    {
      id: 'Q056',
      category: 'antigravity-workspace',
      qEn: 'Which available AI model should I select?',
      qTa: 'எந்த available AI model-ஐத் தேர்வு செய்ய வேண்டும்?',
      aEn: 'Select the default recommended model currently available in your Antigravity model dropdown. Different models may have different speed or usage limits—stick with the recommended option unless your mentor suggests switching.',
      aTa: 'உங்கள் Antigravity model dropdown-ல் காட்டும் default recommended model-ஐத் தேர்வு செய்யுங்கள். Usage limit வந்தால் மட்டும் வேறு available model-க்கு மாறுங்கள்.',
      steps: [
        'Look at the model selector inside the Antigravity Agent window.',
        'Use the default/recommended available model.',
        'If a model reaches a temporary limit, switch to another available option or wait.'
      ],
      commands: [],
      expectedOutput: 'Smooth, responsive code generation for each prompt.',
      commonMistakes: 'Changing models mid-step while an agent response is still running.',
      troubleshooting: 'Wait for the current response to finish before switching models.',
      keywords: ['ai model', 'which model', 'select model', 'dropdown'],
      related: ['Q055', 'Q123']
    },
    {
      id: 'Q057',
      category: 'antigravity-workspace',
      qEn: 'How do I start a new conversation?',
      qTa: 'புதிய AI conversation எவ்வாறு தொடங்குவது?',
      aEn: 'Click the "+" / "New Conversation" button in the Antigravity Agent panel. For a single game, it is usually best to continue the same conversation for Prompts 01–20 so the AI remembers your game structure.',
      aTa: 'Antigravity Agent panel-ல் "+" / "New Conversation" button-ஐ click செய்யுங்கள். ஆனால் ஒரே game-க்கான Prompts 01–20-ஐ ஒரே conversation-ல் தொடர்வது AI உங்கள் code-ஐ நினைவில் கொள்ள உதவும்.',
      steps: [
        'Keep one conversation thread per game (Prompts 01–20).',
        'Only start a new conversation when switching to a DIFFERENT allocated game or if the old chat becomes stuck.'
      ],
      commands: [],
      expectedOutput: 'Clean conversation history linked to your game.',
      commonMistakes: 'Starting a fresh blank chat on every single prompt and losing context of previous steps.',
      troubleshooting: 'If you start a new chat midway, briefly tell the AI to inspect your existing index.html, style.css, and script.js first.',
      keywords: ['new conversation', 'new chat', 'reset chat', 'continue'],
      related: ['Q055', 'Q069']
    },
    {
      id: 'Q058',
      category: 'antigravity-workspace',
      qEn: 'How do I connect my GitHub project with Antigravity?',
      qTa: 'என்னுடைய GitHub project-ஐ Antigravity உடன் எவ்வாறு இணைப்பது?',
      aEn: 'You connect GitHub using Git in Antigravity’s terminal: either clone your existing repository with git clone and open the folder, or open your local folder and run git init -b main followed by git remote add origin.',
      aTa: 'Antigravity terminal-ல் Git மூலம் GitHub-ஐ connect செய்யலாம்: existing repo என்றால் git clone செய்து open செய்யுங்கள்; புதிய local folder என்றால் git init -b main மற்றும் git remote add origin பயன்படுத்துங்கள்.',
      steps: [
        'Open your project folder in Antigravity.',
        'Open Terminal → New Terminal.',
        'Verify connection with git remote -v.'
      ],
      commands: [
        { label: 'Option A: Clone existing repo', cmd: 'git clone https://github.com/USERNAME/REPOSITORY.git', note: 'Open the cloned folder in Antigravity' },
        { label: 'Option B: Verify remote in existing folder', cmd: 'git remote -v', note: 'Confirms origin points to your GitHub repo' }
      ],
      expectedOutput: 'Your Antigravity workspace is linked to your GitHub repository.',
      commonMistakes: 'Assuming opening a folder in Antigravity automatically links it to GitHub.',
      troubleshooting: 'Always confirm git remote -v before your first push.',
      keywords: ['connect github antigravity', 'link github', 'clone', 'origin'],
      related: ['Q048', 'Q049', 'Q050']
    },
    {
      id: 'Q059',
      category: 'antigravity-workspace',
      qEn: 'How do I review and accept AI-generated changes?',
      qTa: 'AI உருவாக்கிய code மாற்றங்களை எவ்வாறு சரிபார்த்து accept செய்வது?',
      aEn: 'After each prompt finishes, read the summary of files changed, check that it matches your game objective, test the game in Chrome/Edge, and verify changes with git status before committing.',
      aTa: 'ஒவ்வொரு prompt முடிந்த பிறகும் மாறிய files பட்டியலைப் பாருங்கள், browser-ல் game run செய்து test செய்யுங்கள், பிறகு git status மூலம் சரிபார்த்து commit செய்யுங்கள்.',
      steps: [
        'Read what files Antigravity created or edited.',
        'Save all files and open index.html in Chrome or Edge.',
        'Playtest the new feature before accepting/moving to the next prompt.',
        'Reject or ask the AI to fix anything that breaks the previous level.'
      ],
      commands: [
        { label: 'Check changed files', cmd: 'git status', note: 'Shows all modified and new files' }
      ],
      expectedOutput: 'You only keep working, verified code changes after every step.',
      commonMistakes: 'Blindly typing the next prompt without testing the previous one.',
      troubleshooting: 'If a change breaks your game, see FAQ Q125 and Q130.',
      keywords: ['review changes', 'accept changes', 'verify ai', 'diff'],
      related: ['Q068', 'Q103', 'Q125']
    },
    {
      id: 'Q060',
      category: 'antigravity-workspace',
      qEn: 'How do I save my project before closing Antigravity?',
      qTa: 'Antigravity மூடும் முன் project-ஐ எவ்வாறு பாதுகாப்பாக சேமிப்பது?',
      aEn: 'Always do three things: save all editor files (File → Save All / Ctrl+S), check git status, and commit + push your latest working version to GitHub.',
      aTa: 'மூன்று படிகள்: (1) File → Save All (Ctrl+S), (2) git status சரிபார்க்கவும், (3) வேலை செய்யும் code-ஐ Git commit மற்றும் GitHub push செய்யுங்கள்.',
      steps: [
        'Click File → Save All (Ctrl+S on Windows/Linux, Cmd+S on macOS).',
        'Run git status to check for uncommitted changes.',
        'Stage, commit, and push your changes to GitHub.',
        'Refresh your GitHub repo in the browser to confirm your files are safe online.'
      ],
      commands: [
        { label: 'Save snapshot to GitHub', cmd: 'git status\ngit add index.html style.css script.js\ngit commit -m "Save verified progress"\ngit push', note: 'Stage any additional asset files you added too' }
      ],
      expectedOutput: 'Clean working tree locally and latest files visible on GitHub.',
      commonMistakes: 'Closing the laptop or lab PC after Ctrl+S without pushing to GitHub.',
      troubleshooting: 'If a push is rejected, see FAQ Q119.',
      keywords: ['save project', 'before closing', 'backup', 'ctrl s', 'push'],
      related: ['Q102', 'Q106', 'Q108']
    }
  ]
});
