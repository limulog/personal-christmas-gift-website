# 🎄 A Christmas Gift, Built with AI

### From a simple idea to an interactive website — and everything I learned along the way.

**A personal Christmas project by LimoLog.**

What started as a random idea for a Christmas gift turned into an interactive website filled with games, little surprises, and a ridiculous amount of kisses.

The goal wasn't just to generate a website with AI.

It was to take an idea, explore its visual direction, build it with AI, run it locally, solve problems, and figure out how to bring it to the real world.

---

## ✨ The Idea

**A Christmas gift with a trillion trillion kisses.**

Instead of buying a regular gift, I decided to build a small interactive world inspired by a drawing my partner made of us.

I wanted it to feel personal, playful, and a little unexpected.

The first step wasn't writing code.

It was figuring out what I wanted to create.

## 🧭 The Workflow

Here's how the idea moved from a thought to a working local project:

```mermaid
flowchart TD
    A["💡 A Random Idea"] --> B["Pinterest<br/>Visual Inspiration"]
    B --> C["ChatGPT<br/>Brainstorming & Planning"]
    C --> D["ChatGPT<br/>Image Prompts"]
    C --> E["Project Requirements"]
    D --> F["Google Flow<br/>Visual Assets"]
    E --> G["Claude<br/>Website Development"]
    F --> G
    G --> H["VS Code<br/>Local Testing & Debugging"]
    H --> I["GitHub<br/>Version Control"]
    I --> J["Cloudflare Workers + D1<br/>Planned Migration & Deployment"]
```

*Note: The website was built and tested locally. Cloud migration and public deployment are still in progress.*

---

## 🛠️ The Process

### 01 — Find Inspiration

I started with Pinterest.

I collected references for cute characters, illustrations, colors, animations, and mini-game ideas.

I didn't have a complete design in mind. I just saved things I liked and used them to explore the visual direction.

**What I learned:** You don't need to figure out every detail before starting. Collect ideas first, then connect them.

### 02 — Organize the Ideas with ChatGPT

Next, I used ChatGPT to turn my scattered ideas into a clearer plan.

I uploaded the original drawing, along with my visual references, and explained what I wanted the website to feel like.

I also used ChatGPT to explore features and prepare image-generation prompts.

**What I learned:** You don't need a perfect prompt. Explain your idea in normal words and refine it through conversation.

### 03 — Create the Visual Assets

I used Google Flow to explore and generate the visual assets.

I provided references and prompts to create characters and scenes that felt like they belonged to the same little world.

Not every result was perfect, so I had to adjust prompts and try again.

**What I learned:** Good visuals aren't just about generating pretty images. They need to work together.

### 04 — Build the Website with Claude

Once I had the project requirements and visual assets, I moved to Claude.

I provided the project brief, images, and instructions about the pages, games, interactions, and overall experience.

Then I reviewed the results, requested changes, and improved the project step by step.

**What I learned:** AI can help write the code, but you still need to guide the process and check what it creates.

### 05 — Handle AI Usage Limits

One frustrating part of working with AI is running into usage limits in the middle of a project.

Here's a workflow that helped me:

- Ask the AI to stop at a safe point.
- Request a summary of completed work.
- Ask which files were created or changed.
- Record exactly what still needs to be done.
- Keep a backup of your project files.

**Important:** Your actual project files are more important than the chat history. Never rely on a conversation as the only copy of your work.

### 06 — Run the Project Locally

After downloading the project, I extracted the folder and opened it in Visual Studio Code.

For the original local version, the basic commands were:

```bash
npm install
npm start
```

The website was available at:

```text
http://localhost:3000
```

If you get an error, copy the complete error message and give it to your AI assistant.

Ask it to explain the problem and provide the exact commands you need.

**What I learned:** Don't just copy commands. Ask what they do, too.

### 07 — Localhost Is Not the Internet

This was one of the biggest lessons of the project.

A website running on your laptop isn't automatically available to everyone else.

A temporary tunnel can expose a local server, but your computer still needs to stay on and the application needs to keep running.

When I started thinking about a permanent public link, I realized my original backend architecture wasn't suitable for the hosting setup I wanted.

The next step became migrating the project to:

- Cloudflare Workers for the backend.
- Workers Static Assets for the frontend.
- Cloudflare D1 for persistent database storage.
- User authentication and private user data.

**The cloud migration and public deployment are still in progress.**

---

## 🧠 One Thing I'd Do Differently: Plan Hosting Before Coding

If I could start this project again, there's one thing I'd change.

I'd explain my hosting and database requirements in the very first message to the AI coding assistant.

I initially focused on the design, features, and user experience. Hosting became a bigger concern later, and changing the architecture took extra work.

So, if your project needs a backend, authentication, or a database, don't leave those decisions until the end.

## 📋 The Most Important Part: Copy This Prompt!

If you're planning to build your own website with AI, **don't wait until the end to think about hosting and databases.**

I learned this the hard way.

I first built my website, then realized I needed a different architecture to support multiple users, private profiles, persistent data, and cloud hosting.

To help you avoid the same problem, here's the prompt I wish I'd used from the very beginning.

### How to use it

1. Describe your website idea in your own words.
2. Attach your drawings, images, references, and any files the AI needs.
3. Copy the entire prompt below and paste it into your **very first message**.
4. Replace the website description in the first line with your own idea.
5. Let the AI explain the architecture before it starts coding.

### 🚀 The Prompt

Copy everything inside this code block:

```text
Build [DESCRIBE YOUR WEBSITE HERE: purpose, pages, features, design, and language].

IMPORTANT: Read all the requirements below before writing any code.

==================================================
1. HOSTING AND ARCHITECTURE
==================================================

I want to deploy this project using Cloudflare's FREE plan.

Plan the architecture for Cloudflare from the beginning.
Do NOT build a Node.js application first and try to migrate it later.

Target architecture:

- One Cloudflare Worker for the backend.
- Cloudflare Workers Static Assets for the frontend.
- Serve frontend files from /public.
- Handle backend requests through /api/*.
- One Cloudflare D1 database for all users.
- Use only services and features compatible with the current Cloudflare Free plan.
- Do not require paid services or a credit card.

Technical requirements:

- Do NOT use Express, better-sqlite3, or Node.js packages that cannot run on Cloudflare Workers.
- Use APIs and libraries compatible with the Workers runtime.
- Check current Cloudflare Free plan limits before choosing the architecture.
- Keep CPU usage, database operations, storage, and request volume within the applicable free-tier limits.
- Do not assume that free-tier limits are unlimited or permanent.
- Workers do not keep in-memory state between requests. Do not rely on in-memory sessions or persistent server variables.
- Use secure, signed sessions with appropriate expiration and cookie settings.
- Use a secure password-hashing method compatible with the Workers runtime and its resource limits. Never store passwords or PINs in plain text.
- Use database constraints and atomic operations to prevent duplicate or conflicting actions.
- Provide all required configuration files, including wrangler.toml, D1 migrations, and npm scripts.

==================================================
2. MULTIPLE USERS AND PRIVATE DATA
==================================================

This website will be used by many different people.

Every person must have their own private profile and data.

IMPORTANT:

- All users share the same Worker and D1 database.
- Do NOT create a separate Worker or database for each person.
- Every user must have a unique user_id.
- When someone enters a new ID and password/PIN for the first time, automatically create their profile.
- Returning users must be able to log in and access their existing data.
- Require both an ID and a password/PIN. Never allow ID-only login.
- Every user-related data table must include a user_id column.
- Every database query involving private user data must be restricted to the authenticated user's ID.
- Get the user_id only from a verified server-side session.
- Never trust a user_id, balance, price, or other sensitive value sent directly by the browser.
- One user's actions must never read, modify, or delete another user's data.
- Test this explicitly with at least two different user accounts.

Security is essential. Treat user isolation as a core requirement, not an optional feature.

==================================================
3. ADMIN AREA
==================================================

Create a protected admin area.

- Use a separate ADMIN_PASSWORD.
- Store it as a Cloudflare secret, not in the source code.
- Never expose admin credentials to the frontend.
- Only authorized administrators can access administrative features.
- Clearly document how to configure the admin secret during deployment.

==================================================
4. DATABASE AND DATA SAFETY
==================================================

- Use Cloudflare D1.
- Design the database schema carefully before implementation.
- Use BigInt on the server for large numbers where appropriate.
- Store large integer values safely as TEXT in SQLite when necessary.
- Prevent one-time actions from being redeemed more than once per user.
- Protect against repeated and simultaneous clicks.
- Use database constraints and atomic operations to enforce these rules.
- Write tests proving that duplicate actions cannot happen.
- Never delete or overwrite existing user data without explicit confirmation.
- Provide safe database migrations whenever the schema changes.
- Include backup instructions before important database changes.

==================================================
5. PROJECT STRUCTURE AND CONFIGURATION
==================================================

Create a clean and maintainable project structure.

Include:

- Frontend files inside /public.
- Worker backend code.
- D1 database schema and migrations.
- wrangler.toml configuration.
- package.json with useful scripts.
- Environment variable and secret configuration instructions.
- A README with setup, local development, testing, and deployment instructions.
- A .gitignore that excludes secrets and local-only files.

Keep the code organized and explain the purpose of important files.

==================================================
6. DEVELOPMENT AND TESTING
==================================================

Before coding:

1. Inspect my requirements and attached files.
2. Explain the proposed architecture.
3. Identify technical limitations and possible problems.
4. Explain how authentication, user isolation, and database storage will work.
5. Ask me about anything essential that is unclear.

Then build the project.

Test locally using Wrangler.

At minimum, test:

- Frontend loading.
- All API endpoints.
- New user registration.
- Login and logout.
- Returning user access.
- Private data isolation between at least two users.
- Protection against unauthorized access.
- Database operations.
- One-time actions and repeated clicks.
- Data persistence after restarting the local environment.
- Production build.
- Wrangler deployment dry-run.

Do not claim that a feature works unless you have actually tested it.

Clearly report:

- What was tested successfully.
- What failed.
- What still needs work.
- What could not be tested.

You cannot deploy to my personal Cloudflare account on my behalf. Be honest about this limitation.

==================================================
7. DEPLOYMENT GUIDE FOR WINDOWS
==================================================

Prepare a simple, beginner-friendly deployment guide for Windows.

Include copyable commands for:

1. Installing or checking the required tools.
2. Logging in to Cloudflare.
3. Creating the D1 database.
4. Configuring the database binding.
5. Applying database migrations.
6. Setting required Cloudflare secrets.
7. Deploying the website.
8. Getting the public HTTPS URL.
9. Testing the deployed website.

Explain exactly where I need to run each command.

Keep my manual steps to a minimum.

==================================================
FINAL INSTRUCTIONS
==================================================

- Preserve all the features and design requirements I described.
- Do not silently remove features to make deployment easier.
- Do not use incompatible technologies.
- Do not create unnecessary complexity.
- Do not overwrite existing files or data without asking.
- Explain important technical decisions in beginner-friendly language.
- If something is impossible within Cloudflare's Free plan, tell me before implementing it and suggest the closest compatible alternative.
- Build the project so it can be maintained and improved later.

Start by explaining the architecture. Do not start coding until the plan is clear.
```

### ⚠️ Before You Start

A few things worth remembering:

- **One database, many users:** Everyone shares one D1 database, but each person's records are separated using their own `user_id`.
- **Protect user accounts:** An ID alone isn't enough. Each person needs their own password or PIN.
- **Free-tier limitations:** Cloudflare's free allowances can change. Ask the AI to check current limits instead of assuming everything will be free forever.
- **Deployment:** The AI can prepare the files and commands, but you'll still need to deploy the project using your own Cloudflare account.

**One final tip:** The more clearly you describe your idea and attach your references at the beginning, the less guessing the AI has to do.

I wish I'd known this before building my first version. 🍋

---

## 🧰 Tools & Resources

| Tool | What I used it for |
|---|---|
| [ChatGPT](https://chatgpt.com/) | Brainstorming, planning, prompts, and problem-solving |
| [Claude](https://claude.ai/) | Website development and code improvements |
| [Pinterest](https://www.pinterest.com/) | Visual inspiration and references |
| [Google Flow](https://labs.google/fx/tools/flow) | Visual asset generation |
| [Visual Studio Code](https://code.visualstudio.com/) | Opening, editing, and running the project |
| [Node.js](https://nodejs.org/) | Running the original local application |
| [GitHub](https://github.com/) | Project files and version control |
| [Cloudflare Workers](https://developers.cloudflare.com/workers/) | Target cloud backend |
| [Cloudflare D1](https://developers.cloudflare.com/d1/) | Target persistent SQL database |

*Availability, pricing, and free-tier allowances may change. Check the current terms of each service before using it.*

---

## 💡 What I Learned

- You can start with an imperfect idea.
- AI can help turn scattered thoughts into a structured plan.
- Visual references make it easier to communicate a design direction.
- Good results come from iteration, not one magical prompt.
- AI-generated code still needs to be reviewed and tested.
- Running a website locally is only one part of building a real product.
- Hosting, authentication, and database architecture should be considered from day one.

---

## 🎁 The Final Goal

A small Christmas idea became a much bigger learning project.

Not just making AI generate code, but learning how to guide it, work with it, fix problems, and bring an idea closer to the real world.

**Build with curiosity. Learn by making.**

— **LimoLog** 🍋

---

*Project status: The local website has been built. Cloud migration and public deployment are the next milestones.*
