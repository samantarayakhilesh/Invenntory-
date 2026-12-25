# Shelfmark

Grocery store inventory management with customer billing, printable receipts, real-time low-stock and out-of-stock alerts, and daily / end-of-month income reports.

## GitHub Pages Deployment

A GitHub Actions workflow (`.github/workflows/deploy.yml`) is included to automatically build and publish this app to GitHub Pages whenever changes are pushed to `main`.

1. Push this repository to GitHub.
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Wait ~1 minute for the **Deploy to GitHub Pages** workflow under the **Actions** tab to finish — your live deployment link will be:
   `https://samantarayakhilesh.github.io/Invenntory-/`

### Firebase Sign-In Setup for GitHub Pages

To allow Google Sign-In on your GitHub Pages link, open [Firebase Authentication Settings](https://console.firebase.google.com/project/evocative-kite-v8spf/authentication/settings) and add this domain under **Authorized domains**:
`samantarayakhilesh.github.io`
