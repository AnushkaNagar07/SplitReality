<div align="center">

# SplitReality

**One moment, infinite realities.**

<img src="docs/crossroads.jpg" width="100%" alt="A traveler faces four pastel roads through sunlit hills at sunrise">

<sub>Crossroads · Concept artwork</sub>

[The experience](#the-experience) · [Under the hood](#under-the-hood) · [Run locally](#run-locally) · [Roadmap](#roadmap)

</div>

> *“I wrote the message, read it twice, and deleted it. What if I’d pressed send?”*

SplitReality turns a moment you still think about into four possible stories. Describe what happened, choose a road at a 3D crossroads, and follow your traveler into a conversation shaped by that choice.

Each path is fiction. You can go back and explore another whenever you’re curious.

## The experience

**01 &nbsp; Start with a moment**  
The hourglass moves as you scroll. Pick a traveler and write the question you keep coming back to. A single sentence is enough.

**02 &nbsp; Choose a road**  
Four paths open across the hills at sunrise. Hover over one and it lights up while the others fade. Take a closer look, then choose the possibility you want to explore.

**03 &nbsp; Follow your traveler**  
The camera follows as your traveler turns and walks down the road. A warm fade reveals the story’s title. Use **Skip** to jump straight into the scene.

**04 &nbsp; Continue the story**  
Read the scene in immersive view or switch to chat to write your next move. Return to **Crossroads** to try another path with the same traveler.

### One message, four possible openings

<p align="center">
  <img src="docs/rose.jpg" width="24%" alt="Rose dawn">
  <img src="docs/peach.jpg" width="24%" alt="Peach sunset">
  <img src="docs/sage.jpg" width="24%" alt="Sage hills">
  <img src="docs/lavender.jpg" width="24%" alt="Lavender twilight">
</p>

| Path | What happens after you press send? |
| :--- | :--- |
| 🌸 **The reply** | Three dots appear. “I’ve been trying to find the words too.” |
| 🌅 **The invitation** | A voice note arrives with the sound of a train behind it. “Can you get to the station by six?” |
| 🌿 **The quiet** | By morning, there’s still no answer. You take the long way to class and finally call your sister. |
| 🌙 **The wrong number** | “I think you meant this for someone else. But for what it’s worth, I’d send it again.” |

*An example written for this README. Gemini generates new possibilities from each scenario.*

## Under the hood

| Layer | Technology | Role |
| --- | --- | --- |
| Interface | React, TypeScript, Vite, Tailwind CSS | Homepage, scenario input and conversation views |
| 3D world | Three.js, WebGL, Mixamo FBX | Terrain, road lighting, character motion and camera transitions |
| Story generation | Node.js, TypeScript, Google Gemini | Generates alternate realities and continues the conversation |
| Accounts and data | Supabase | Authentication and session storage |

### Keeping the crossroads responsive

Early builds froze while the browser calculated the roads. Moving that work into a Web Worker and reusing scene assets brought the reported production cold load from **38.9 seconds to 4.9 seconds** in development testing. The first visit can still take longer while the selected traveler downloads.

## Run locally

The full experience requires Node.js, npm, access to the app and private character assets, a Gemini API key, and a configured Supabase project. Ask a maintainer for access to the project’s database setup and assets before starting.

### 1. Install the app

```bash
git clone https://github.com/AnushkaNagar07/SplitReality.git
cd SplitReality
npm ci --include=optional
```

### 2. Add the travelers

From the project root, run the asset setup script in Bash or Git Bash with GitHub access to the private assets repository.

```bash
bash .devcontainer/setup-assets.sh
```

In **GitHub Codespaces**, the startup configuration runs this script automatically after you authorize repository access. Check that both folders below contain four FBX files each. A Codespace can still open after an asset download fails.

```text
public/assets/splitreality-assets/
├── FEMALE/    # Idle, walking, left turn, right turn
└── MALE/      # Idle, walking, left turn, right turn
```

Preserve the original filenames, including spaces and capitalization. Keep the character files out of the main repository.

### 3. Configure the environment

Create a local `.env` in the project root or set the same variables in your Codespace.

```dotenv
GEMINI_API_KEY=
SUPABASE_SERVICE_ROLE_KEY=
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

> [!IMPORTANT]
> Keep the Gemini key and Supabase service role key on the server. Never prefix them with `VITE_` or commit your `.env` file. The two `VITE_` variables above are used by the browser.

### 4. Start the app

```bash
npm run dev
```

Open the frontend URL printed by Vite. Enter a scenario, check that four roads and a traveler appear, and follow one road into the conversation room.

<details>
<summary><strong>Troubleshooting</strong></summary>

| Symptom | What to check |
| --- | --- |
| Vite reports a missing Tailwind native binding | Run `npm ci --include=optional` in the environment where the app runs, then restart the dev server. |
| An error asks for an OpenAI key | Older interface messages mention OpenAI. Check that the running server has `GEMINI_API_KEY` and restart it after changes. |
| The landscape loads without a traveler | Check the asset script output, repository access and all eight FBX filenames. |
| Supabase reports permission denied for `sessions` | Verify the server credentials belong to the correct project. Check permissions for the specific database operation that failed. |

</details>

## Roadmap

- [ ] Add three story-specific decisions to each immersive scene.
- [ ] Preserve the same conversation, draft and selected branch across views and when reopening a saved reality.
- [ ] Verify the full journey in both collaborators’ Codespaces and check mobile scrolling when the opening message appears.
- [ ] Review character asset licensing and delivery before a public launch.

---

<div align="center">

*Which road would you take first?*

</div>
