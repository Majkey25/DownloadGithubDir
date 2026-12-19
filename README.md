# DownloadGithubDir

[![Release](https://img.shields.io/badge/release-v1.0.1-blue)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![Stars](https://img.shields.io/badge/stars-★-lightgrey)
![Forks](https://img.shields.io/badge/forks-🍴-lightgrey)
![Issues](https://img.shields.io/badge/issues-open-lightgrey)
![PRs](https://img.shields.io/badge/PRs-open-lightgrey)
![Last Commit](https://img.shields.io/badge/last%20commit-recent-lightgrey)
[![GitHub Pages](https://img.shields.io/badge/pages-deploy-blueviolet)](./.github/workflows/pages.yml)

Download one folder from a GitHub repository as a ZIP. Paste the folder URL into the browser and choose the revision you want to keep.

## Table of contents
- [Highlights](#highlights)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Usage](#usage)
- [Deploy to GitHub Pages](#deploy-to-github-pages)
- [Configuration](#configuration)
- [Security & privacy](#security--privacy)
- [Limits](#limits)
- [Tech stack](#tech-stack)
- [Release](#release)
- [Contributing](#contributing)
- [License](#license)

## Highlights
- Download any GitHub folder by URL or by `owner/repo/path`.
- Optional branch/tag and GitHub token support (rate limits + private repos).
- Parallel file fetch, JSZip packaging, live progress, cancel support.
- Responsive UI, sample shortcuts, and no application backend.
- GitHub Pages workflow included for one-click hosting.

## How it works

A branch can move while a download is running. [The downloader](assets/app.js) resolves the revision once and uses that commit for the rest of the operation.

```mermaid
flowchart TD
    URL["Folder URL and optional ref"] --> SHA["Resolve commit"]
    SHA --> Tree["Find the directory tree"]
    Tree --> OK{"Complete and safe to extract?"}
    OK -->|No| Stop["Stop before saving a ZIP"]
    OK -->|Yes| Blobs["Fetch distinct blobs"]
    Blobs --> ZIP["Write each original path into the ZIP"]
```

If a large folder fails because GitHub truncated the tree, select a smaller subfolder. If a filename is rejected, check the [ZIP path rules](assets/zip-path.js).

## Quick start
```bash
python -m http.server 8000
# open http://localhost:8000
```

## Usage
1. Paste a GitHub folder URL or `owner/repo/path` (e.g. `octocat/Hello-World/docs`).
2. Optional: add a branch or tag.
3. Optional: add a GitHub token for higher rate limits or private repos.
4. Click **Download ZIP** and monitor progress.

## Deploy to GitHub Pages
1. Push this repo to GitHub on the `main` branch.
2. In GitHub → **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/pages.yml` deploys automatically on each push.

## Configuration
- **Branch or tag** overrides the revision while keeping the folder from the URL. You can also enter a commit SHA.
- If a branch and tag share a name, `/tree/main/src` selects the branch. Use `/tree/refs/tags/main/src` for the tag or `/tree/refs/heads/main/src` for the branch.
- **Token**: Provide a fine-scoped Personal Access Token if you see `403` or need private access.

## Security & privacy
- Tokens are sent only to GitHub API URLs and are never stored.
- The app is static and runs entirely on the client.
- [Privacy, terms and contact](legal.html) describe GitHub requests and hosting logs.
- JSZip and FileSaver.js are served locally from `assets/vendor`; their license notices are included.

## Limits
- Hard cap of 4,000 files and 250 MiB per ZIP to bound browser memory use.
- Truncated GitHub trees and folders containing submodules are refused instead of producing partial ZIPs.
- File names with traversal, Windows device names, or other unsafe extraction syntax are refused.
- If you hit `403` or API limits, add a token or narrow the folder.

## Tech stack
- Vanilla JS + Fetch API
- JSZip + FileSaver
- Static HTML/CSS with no build step

## Release
- Current release: **v1.0.1** (see [CHANGELOG.md](CHANGELOG.md)).
- Versioning follows [SemVer](https://semver.org/).

## Contributing

Anyone can contribute. See [Contributing](CONTRIBUTING.md) for the fork-and-PR process and how to check your change.

1. Fork the repo and create a feature branch.
2. Keep changes small and focused.
3. Open a pull request with a clear description.

## License
MIT
