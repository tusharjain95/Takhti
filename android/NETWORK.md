# Networked APK candidate

The APK is still an offline-first native app. Its embedded WebView keeps network loads blocked and can load only fixed packaged files. An app-origin-only native bridge connects to the Takhti production API and the specified Google Drive and Calendar paths. It does not follow redirects. The Gemini key remains server-side. Google credentials are held in native memory and do not pass into the WebView.

Google sign-in starts from Settings using Android Credential Manager and the registered release package/certificate. The server validates the Google account before the app can connect Drive or Calendar. Keep AI off until opted in for fresh handwriting. Reminder preferences start blank. Digest remains in-app with no background notification. The production web deployment is not changed by this candidate branch.

Tests cover allowed and disallowed routes and the packaged mobile UI using fake replies. An owner must still install the signed update and verify native sign-in, Google consent, Drive sync and Gemini on an Android device. This prerequisite is not passed by a mocked test. Test only synthetic non-sensitive handwriting; do not send Google Drive records to Gemini. Keep the same package and signer; do not uninstall an existing copy to install an update unless the user has backed up local notes.
