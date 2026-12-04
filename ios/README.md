# Bike Pharma for iPhone

Bundle ID `com.bikepharma.app` · version 1.0.0 · iPhone only · iOS 15 or newer · build with Xcode 26 or newer.

## Upload to App Store Connect from a Mac

1. Open `BikePharma.xcodeproj` in Xcode.
2. Target BikePharma > Signing & Capabilities: choose your Team and keep "Automatically manage signing" on.
3. Target BikePharma > General: raise the Build number for every new upload.
4. Product > Archive, then Distribute App > App Store Connect > Upload.

## What is inside

- `BikePharma/MainViewController.swift`: the app screen, its launch cover and the no-internet screen.
- `BikePharma/NativeBridge.swift`: print and save bills as PDF, save files, share, location.
- `BikePharma/Info.plist`: name, permissions text, launch screen. No extra encryption (no export papers).
- `project.yml`: the project description (XcodeGen). `BikePharma.xcodeproj` is made from it.
