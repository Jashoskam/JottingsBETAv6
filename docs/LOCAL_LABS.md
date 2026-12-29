# JottingLabs Local studio

Choose **Open JottingLabs** on the home screen or visit `/labs`. Developer Studio stays at `/jottinglabs` with its own server permissions. Neither workspace opens the other’s data automatically.

## From brief to a launch kit

1. Write a product name, audience and goal. Import a Markdown or text note of up to 1,800 characters from Jottings if you already have a brief.
2. Enter copy yourself or open **Draft with Ollama**. Enter an installed local model name. **Suggest copy** sends the product name and brief to the loopback Ollama server. Check the model runs locally before using confidential briefs. A blocked origin, unavailable server or incomplete response leaves the draft unchanged. Review and apply suggestions explicitly.
3. Choose a brand color. The editor picks black or white for contrast. Review the SVG previews for fit and glyph support. Enter a whole INR price. Click the action in the page preview and change the unit count to test the total. The sample product is a price calculator with no payment processing.
4. Use **Save checkpoint** before editing. The last 30 snapshots live in this tab. **Save project** writes the current fields to JSON. Import that file to resume. The ZIP includes the brief and review notes, so check both before sharing.
5. Choose **Export kit** after filling the required fields. Open index.html locally. Compare both SVGs with the page and inspect tokens.json. Review README.txt before running any optional native scripts. Native scripts are manual handoffs. They do not report success to Jottings or sync edits back.
6. In **Film**, add 1–12 owned clips. Trim in seconds, order clips, add captions, select orientation and render up to three minutes. Keep the tab visible. Playback and audio depend on browser codecs and the source. Inspect the final download for sync and sound. Rendering in real time can introduce timing variation. A cancelled render keeps the previous result.
7. Download the video separately. Use **Save cuts** to preserve cut points and captions. Reopen the original files and restore cuts.json. Matching uses names and sizes. Check each clip visually. Neither the video nor the edit list is included in project.json.

## Release checks

Run `node_modules/.bin/vitest run src/__tests__/labsProject.test.tsx src/__tests__/studioReadiness.test.ts` after installing dependencies. Also run the full suite with loopback networking available. Before a public release, test recording and playback on Mac, iPhone and Android, exercise an installed local model, open every native project, and verify edits survive a save and reopen in the target app. The generated ZIP does not verify those steps.

For the local release folder on this Mac, run `/bin/bash ./Upload-Jottings.command --check` from the root to verify the patch checksum. Without --check the script clones the beta branch by SSH, checks and applies the patch, and pushes only that branch. It needs the release-desktop directory on this Mac. No change to macOS security settings is required.
