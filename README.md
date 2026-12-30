# IT Asset Tracker

Track who has each device, see which assets expire next, and export filtered inventory reports. The responsive dashboard runs on Firebase Hosting with email and password sign-in and Cloud Firestore.

[![Tests](https://github.com/saifulallifnaadh/it-asset-tracker/actions/workflows/test.yml/badge.svg)](https://github.com/saifulallifnaadh/it-asset-tracker/actions/workflows/test.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Dashboard showing fictional assets and upcoming expiries](docs/dashboard.png)

## Features

- Find laptops, desktops, printers and network devices by asset number, category or assignee.
- Filter by status and review expiries for the next calendar month.
- Add and edit records as IT staff. Administrators can also archive assets.
- Export the filtered list to Word or use the browser's print dialog to save a PDF.
- Use the same interface on desktop and mobile, with reduced motion support.

Expiry dates follow Malaysia time (UTC+8). An asset is valid through its expiry date. Once that date passes, the editor and Firestore rules block setting the asset to Active until its expiry date is updated. Asset numbers are case-insensitive. Archiving reserves the number and renaming releases the previous number.

## Build and test

Use Node.js 24, npm, Java 25 and Microsoft Edge. The test suite uses a browser and disposable Firebase emulators. It creates fictional records and needs no production account.

```sh
git clone https://github.com/saifulallifnaadh/it-asset-tracker.git
cd it-asset-tracker
npm ci
npm run build
npm test
```

To use Chrome instead of Edge, set the environment variable `TEST_BROWSER` to `chrome`. Leave ports 8080 and 9099 available. The Firebase CLI downloads the emulator on the first run. Tests clear only the local `demo-tracker` Firestore emulator.

## Deploy your own instance

Use a dedicated Firebase project. Deployment replaces its Hosting content and Firestore rules. This repository includes no production credentials or inventory.

1. In the [Firebase console](https://console.firebase.google.com/), create a project and register a web app.
2. Enable **Email/Password** in Authentication. Create a user and copy their UID.
3. Create the default Cloud Firestore database in Native mode with production rules.
4. Create a document in the `users` collection. Use the UID as the document ID, set `active` to the boolean `true`, and set `role` to the string `Admin`. Leave the `assets` and `tags` collections empty.
5. Replace `YOUR_PROJECT_ID` below with your Firebase project ID and run these commands from the project folder.

```sh
npx firebase login
npm run deploy -- --project YOUR_PROJECT_ID
```

Open the Hosting URL printed by Firebase and sign in with the new account. Hosting supplies the web configuration at `/__/firebase/init.json`. Opening the HTML file directly skips that configuration.

For additional staff, create an Authentication account and a matching `users` document with `active` set to `true` and `role` set to `IT_Staff`. Set `active` to `false` to revoke future database access. The app loads all unarchived assets after sign-in and after saves, so monitor Firestore reads as the inventory grows.

## Contributing

Open an issue or submit a pull request. Run the build and tests before submitting changes. Use fictional inventory in examples and keep credentials, database exports and local project settings out of Git. GitHub Actions runs the checks on pull requests and pushes to `main`. Deployment is manual.

## License

Released under the [MIT License](LICENSE).
