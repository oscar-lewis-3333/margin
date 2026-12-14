# Publishing the app with GitHub Pages

GitHub Pages turns a GitHub repository into a website, for free. These steps
put this folder on GitHub and switch Pages on. They take about fifteen
minutes the first time. Nothing here costs money.

The site's address will be `https://<your-username>.github.io/<repository-name>/`.

## Before you start

1. **Put your name in the licence.** Open `LICENSE` in a text editor and
   replace `[your name]` with the name you want shown as the copyright holder.
   Save it.
2. **Check the email address in the history.** Every commit so far records the
   email address your computer's git is set up with. Publishing the repository
   makes it visible to anyone. If you would rather show GitHub's private
   address instead (`<number>+<username>@users.noreply.github.com`, listed at
   github.com › Settings › Emails), the existing commits need rewriting before
   you publish; ask for this to be done, as it changes the project's history.
3. **Decide on public or private.** On a free GitHub account, Pages only works
   for a **public** repository. Public means anyone who finds the repository
   can read the code and its history, even if you never share the link. If
   you would rather wait, you can do steps A and B with the repository set to
   private, and make it public later, just before step C.

## A. Install GitHub Desktop and sign in

GitHub Desktop is GitHub's own app for uploading a folder without using the
command line.

1. Download it from <https://desktop.github.com> and open the downloaded file
   to install it (drag it into Applications if asked).
2. Open GitHub Desktop. Choose **Sign in to GitHub.com** and sign in with your
   GitHub account in the browser window that opens; allow GitHub Desktop when
   asked. (If you skipped this screen: **GitHub Desktop › Settings… ›
   Accounts › Sign In**.)
3. If it asks for your name and email for commits, accept what it offers, or
   tick the option to keep your email private.

## B. Upload the project

The folder is already a git repository with its full history, so you only
need to publish it.

1. In GitHub Desktop: **File › Add Local Repository…**
2. Click **Choose…**, select the project folder (`Desktop/python/margin`), and
   click **Add Repository**.
3. If your licence change from "Before you start" shows in the list of
   changes on the left: type `Add copyright holder` in the **Summary** box at
   the bottom left and click **Commit to main**.
4. Click **Publish repository** (top right).
5. In the window that opens:
   - **Name:** any name you like. You can rename it later; the app does not
     depend on the name.
   - **Description:** optional.
   - **Keep this code private:** untick it for a public repository (see
     "Before you start").
   - Click **Publish Repository**.
6. Wait until the button at the top changes to **Fetch origin** (about a
   minute; it uploads about 400 files, 10 MB). Then click **Repository › View
   on GitHub** to see it in your browser.

## C. Switch on GitHub Pages

1. On the repository's page on github.com, click **Settings** (in the row of
   tabs near the top: Code, Issues, Pull requests, ..., Settings).
2. In the list on the left, under **Code and automation**, click **Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Under **Branch**, choose **main** and the folder **/ (root)**, then click
   **Save**.
5. Wait one or two minutes, then reload the Pages settings page. At the top it
   will say **Your site is live at https://…**, with a **Visit site** button.
   (You can watch progress in the repository's **Actions** tab: a run called
   "pages build and deployment" turns green when it is done.)
6. Open the site. The start screen should appear. In Settings, the version at
   the bottom should match the one in `index.html`.

The site uses https automatically (**Enforce HTTPS** is ticked on the same
page).

## Updating the site later

1. Make your changes, then run `node tools/stamp.mjs` in the project folder
   (see CONTRIBUTING.md).
2. In GitHub Desktop, write a summary, click **Commit to main**, then click
   **Push origin** at the top.
3. The site updates itself within a minute or two. GitHub's servers may keep
   the old page for up to ten minutes; an ordinary reload after that shows the
   new version.

## Renaming the repository later

On github.com: **Settings › General › Repository name**, type the new name,
**Rename**. The site moves to the new address and the old address stops
working. GitHub Desktop follows the rename on its own. Keys and notes saved
in a browser are kept, because they belong to `<your-username>.github.io`,
not to the repository's name.

## If something goes wrong

- **The site shows a 404 page:** wait a few more minutes after switching Pages
  on; check that the branch is **main** and the folder **/ (root)**.
- **The page loads but stays blank:** make sure `index.html` is at the top of
  the repository (not inside another folder).
- **"Publish repository" is missing in GitHub Desktop:** the repository is
  already published; use **Repository › View on GitHub**.
