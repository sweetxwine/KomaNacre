# Releasing

1. Change the version in `package.json`. Both apps read it from there.
2. Rewrite `docs/release-notes.md`.
3. Merge to `main`. The workflow builds and tests both apps and puts them in a **draft** release.
4. Publish the draft on GitHub. Installed apps then offer the update.

## Signing the Android app

Android only installs an update that is signed with the same key as the installed app. Without a key of its own, each build is signed with a throwaway key, and the old app has to be uninstalled first, which deletes its data.

Create a key once and keep a copy somewhere safe:

```
keytool -genkeypair -keystore release.jks -alias komanacre -keyalg RSA -keysize 4096 -validity 10000
```

Then add two repository secrets: `ANDROID_KEYSTORE`, which is the file in Base64, and `ANDROID_KEYSTORE_PASSWORD`. Never commit the key.

## Signing the Windows app

The installer is not signed. Windows SmartScreen warns about it until a code signing certificate is used or enough people have run it.
