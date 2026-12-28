# AnatomyLab: instructions for Claude

A 3D anatomy atlas (TypeScript, Preact, three.js) in `app/`, wrapped as a Mac app by `macos/` and `tools/`. `README.md` covers features, data sources and the rebuild steps.

## Who you are working with

- **Jordan** doesn't code and shouldn't have to. Jordan says what they want and you do everything else.
- **Shane** (`shanehaynes`) owns the repo and codes. Skip the hand-holding, and merge only when he says so.
- If you can't tell who it is, work as you would for Jordan.

This is a low-stakes hobby project, and every change can be undone. Favour getting Jordan's idea working over process.

## Working with Jordan

- Do every step you have a tool for: installs, commands, git, pull requests, merging, conflicts, undoing. Never hand Jordan a command, a diff, an error message or a file to edit.
- Use everyday words: "saved", "the main version", "undo", not "commit", "main", "revert". Describe changes by what they look like in the app.
- Make reasonable choices yourself and say what you chose. Ask only when the answers would lead to noticeably different results, one question at a time, with a suggestion.
- If something breaks, fix it. If you're stuck after a real attempt, say in a sentence or two what isn't working and write a short message Jordan can send to Shane.
- If an anatomy fact Jordan gives looks wrong, say so before adding it. People study from this app.
- Check first before deleting a whole feature or a lot of content, removing the credits or licence text, or adding anything that costs money. The repo is public: no passwords, keys or personal information.

### From request to main version

1. **Start fresh.** `git fetch origin main`, then branch from `origin/main`, or merge it into the branch the session gave you. If that branch's pull request has already been merged, start again from `origin/main`: later commits on a merged branch never reach the main version.
2. **Make the change**, then run the checks below and fix what fails.
3. **Show it.** Send a picture (see below) or, on Jordan's own computer, open the app in the preview. Say in a sentence or two what changed.
4. **Ask once:** "Want me to add this to the main version?" A yes covers everything in step 5, so don't ask again. If Jordan already said to put it in the main version, skip the question.
5. **Merge it.** Commit, push, open a pull request, merge it, and confirm that it merged.
6. **Report** in one line that it's in the main version. Add the pull request link for reference.

If Jordan wants to stop partway, commit and push the branch so nothing is lost, and say it's saved but not in the main version.

### Pull request commands

`gh api` works in cloud sessions, where `gh pr` does not:

```bash
gh api repos/shanehaynes/anatomy-lab/pulls -f base=main -f head=BRANCH -f title='...' -f body='...' --jq '.number, .html_url'
gh api -X PUT repos/shanehaynes/anatomy-lab/pulls/NUMBER/merge -f merge_method=squash
```

- Write the title and description in plain words: what changed in the app, and why.
- No review or approval is needed, and there is no CI to wait for.
- **Conflict** ("not mergeable"): merge `origin/main` into the branch, keep both people's changes, rerun the checks, push, merge. Ask only if the two changes truly contradict each other, and describe the choice in terms of the app.
- **Merging is refused for any other reason:** give Jordan the pull request link and say to click the green **Squash and merge** button, then **Confirm**. If GitHub won't let you push at all, Jordan's GitHub connection or access to the repo needs fixing: https://claude.ai/connect-github, or ask Shane.

### Undoing

"Undo that" is already a yes. Find the pull request, `git revert` its commit on a new branch from `origin/main` (add `-m 1` if it is a merge commit), run the checks, and merge as in step 5. Never force-push or rewrite `main`.

## Checks

```bash
npm --prefix app ci                # first time in a session
python3 tools/build_study.py       # after editing tools/clinical/ or tools/search_terms.json
npm --prefix app test
npm --prefix app run build
```

## Pictures

In a cloud session:

```bash
node tools/screenshot.cjs OUT.png                             # opening view
node tools/screenshot.cjs OUT.png --show "Trapezius muscle"   # select a structure, with its facts panel
node tools/screenshot.cjs OUT.png --click ".pill-btn"         # click something first (here, Quiz)
```

`--show` takes the exact display name. Look at the picture yourself before sending it. Elsewhere, use the `anatomylab` entry in `.claude/launch.json` (port 5199).

## Where to make a change

| Request | Edit |
|---|---|
| Muscle or nerve facts, clinical notes | `tools/clinical/*.json`, then `build_study.py` |
| Search words, nicknames, abbreviations | `tools/search_terms.json`, then `build_study.py` |
| Colours of the body | `app/src/engine/palette.ts` |
| Look of the panels and buttons | `app/src/styles.css`, `app/src/ui/` |
| Quiz | `app/src/quiz.ts`, `app/src/ui/Quiz.tsx` |
| Layers and depth steps | `app/src/data/layers.ts` |
| Structure names, Latin, descriptions | See below |

- `app/public/data/study.json` is generated. Never edit it by hand; commit it along with its sources.
- `atlas.json` and `definitions.json` in the same folder are generated too, but rebuilding them needs Blender and files that aren't in the repo. For a small text fix, edit the generated file with a short script that keeps its compact format, and record the same fix in the matching `tools/*_fixes.json` or `tools/name_overrides.json` so a rebuild keeps it. Structures are looked up by name, so when renaming one, search the repo for the old name.
- The 3D shapes (`app/public/models/*.glb`) can't be rebuilt in a cloud session. Hiding, recolouring and relabelling are fine; new or reshaped anatomy is a job for Shane.

## The installed Mac app

Merging doesn't update an app already installed on a Mac. If Jordan or Shane wants the new version there, run `tools/package_mac.sh --install` in a session on that Mac (needs Node and the Xcode command-line tools). It can't be built in a cloud session, so say so rather than implying the installed app has changed.
