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

### 📋 A Copyable Prompt for Your Next Project

The following prompt is designed for projects targeting Cloudflare's Free plan.

**How to use it:**

1. First, describe the website you want to build.
2. Attach your reference images and other necessary files.
3. Paste the prompt below into that same first message.
4. Replace the bracketed description with your own project idea.

<details>
<summary><strong>Click to expand the full prompt</strong></summary>

```text
Build [describe your website here: purpose, pages, features, design, language].

HOSTING (decide this from the start, do not build for Node first):

- Target Cloudflare's FREE plan: one Cloudflare Worker + Workers Static Assets (serve the website from /public, run the Worker only for /api/*) + one D1 database.
- Do not use paid services or require a credit card.
- Do NOT use Express, better-sqlite3, or anything that cannot run on Cloudflare Workers.
- Check the current Cloudflare Free plan limits and make sure the architecture is compatible with them. Do not assume limits are unlimited or permanent.
- Account for Workers' CPU limits, D1's transaction capabilities, and the fact that Workers do not keep in-memory state between requests.
- Use secure authentication and session handling compatible with Workers. Do not store passwords in plain text or use an insecure password-hashing shortcut.
- Use atomic database operations, constraints, and appropriate rate limiting to prevent duplicate actions and abuse.
- Provide wrangler.toml, a D1 migrations folder, and npm scripts for local development, schema setup, and deployment.

USERS (important):

- Many different people will use the same deployed website, and each person must have their OWN private data automatically.
- I do NOT want to create a separate database or Worker for each person.
- Each person enters their own ID and PIN/password.
- The first time an ID is used, create that person's profile automatically.
- Returning users must be able to log in and access their existing data.
- Every user-related data table must have a user_id column.
- Every database query involving user data must be restricted to the authenticated user's ID.
- The user_id must come only from a verified server-side session. Never trust a user_id, balance, price, or other sensitive value sent by the browser.
- One person's actions must never read, change, or delete another person's data.
- Test user isolation explicitly with at least two different accounts.
- Never allow ID-only login without a secret.
- Add a protected admin area using a separate ADMIN_PASSWORD stored as a Cloudflare secret.

DATA SAFETY:

- For large numbers, use BigInt on the server where appropriate and store them safely as TEXT in the database.
- Each one-time action must be redeemable only once per user, even with repeated or simultaneous clicks.
- Prove this with tests.
- Never delete or overwrite existing data without explicit confirmation.
- If the schema changes later, provide a safe migration and a backup step.

HOW TO WORK:

- First inspect the requirements and explain the proposed architecture.
- Identify any technical limitations before writing code.
- Then build the complete project.
- Test locally using Wrangler.
- Test the API, authentication, user isolation, database operations, one-time actions, and data persistence after restarting the local environment.
- Run a production build and Wrangler deploy --dry-run.
- Do not claim anything works unless you have tested it.
- Clearly explain what you could NOT test. You cannot deploy to my personal Cloudflare account on my behalf.
- Give me a short, step-by-step deployment guide for Windows, including:
  1. Logging in to Cloudflare.
  2. Creating the D1 database.
  3. Applying database migrations.
  4. Setting required secrets.
  5. Deploying the website.
- Include every command in a copyable format.
- Keep my manual steps to a minimum.
```

</details>

**A few important things to understand:**

- **One database for everyone:** All users share one D1 database, but their records are separated using `user_id`. You don't need a separate database for every person.
- **An ID is not a password:** Users need both an ID and a secret PIN/password. Otherwise, someone who guesses another person's ID could access their profile.
- **Deployment still requires your account:** The AI can prepare the project and provide the commands, but you must run the deployment steps using your own Cloudflare account.
- **Free doesn't mean unlimited:** Cloudflare's plan limits and policies can change. Check the current allowances before deploying.

**My biggest takeaway:** Tell your AI where the project needs to run before it starts writing code. It can save you from major architectural changes later.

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
