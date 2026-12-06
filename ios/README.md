# Bike Pharma for iPhone

Bundle ID `com.bikepharma.app` · version 1.0.0 · iPhone only · iOS 15 or newer · build with Xcode 26 or newer.

## Upload to App Store Connect from a Mac

1. Open `BikePharma.xcodeproj` in Xcode.
2. Target BikePharma > Signing & Capabilities: choose your Team and keep "Automatically manage signing" on.
3. Target BikePharma > General: raise the Build number for every new upload.
4. Product > Archive, then Distribute App > App Store Connect > Upload.

## Opens at once, updates by itself

The app screens (bikepharma.com/app.html) are inside the app (`BikePharma/Screens/`, put there by the GitHub build
from the live site) and kept on the iPhone. On every open the app asks bikepharma.com only "has it changed?"; a newer
copy is downloaded in the background and shown on that open when it arrives within the first seconds, else on the next
open. So website updates reach the app without an App Store upload; a new upload is needed only for the app itself
(name, icon, permissions, Swift code). Logins and data come from bikepharma.com as before.

## What is inside

- `BikePharma/MainViewController.swift`: the app screen, its launch cover and the no-internet screen.
- `BikePharma/AppCopy.swift`: the app screens kept on the iPhone and the "has it changed?" check.
- `BikePharma/NativeBridge.swift`: print and save bills as PDF, save files, share, location.
- `BikePharma/Info.plist`: name, permissions text, launch screen. No extra encryption (no export papers).
- `project.yml`: the project description (XcodeGen). `BikePharma.xcodeproj` is made from it.
