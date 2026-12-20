# Turn on Google and Apple sign-in

The code is in place on the website, iPhone and Android. Each provider stays hidden on the website and in release apps until its ids are filled in. Phone and password works without any of this.

The ids are public. No client secret or private key is needed, so don't add one.

## Google

In [Google Cloud → Google Auth Platform](https://console.cloud.google.com/auth/clients), in one project:

1. Fill in the consent screen (app name, support email, `thekada.in` as an authorised domain, the privacy and terms links) and publish it. The website uses `openid email`. Set the server-only `ADMIN_GOOGLE_EMAIL` to the authorized Gmail address to enable Google admin login.
2. Create a **Web application** client. Add this authorised redirect URI: `https://ledger.thekada.in/auth/callback`. For local work also add `http://localhost:3100/auth/callback`.
3. Create an **iOS** client with bundle id `in.thekada.kadaLedger`.
4. Create an **Android** client with package `com.thekadaledger.app` and the SHA-1 of Play's app signing key (Play Console → App integrity). Make another for the upload key to test builds installed outside Play.

Then set:

| Where | What |
| --- | --- |
| Vercel, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | the Web client id |
| `mobile/lib/core/config.dart`, `googleServerClientId` | the Web client id |
| `mobile/lib/core/config.dart`, `googleIosClientId` | the iOS client id |
| `mobile/ios/Runner/Info.plist` | a URL scheme with the iOS client id reversed (`com.googleusercontent.apps.…`). Google's SDK stops the app without it |

## Apple

In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list), signed in to the team that owns the app:

1. Open the App ID `in.thekada.kadaLedger` and turn on **Sign in with Apple** as a primary App ID. This is all the iPhone app needs.
2. Create a **Services ID**, for example `in.thekada.kadaLedger.web`. Turn on Sign in with Apple, choose the App ID above as its primary, and add the domain `ledger.thekada.in` with these return URLs:
   - `https://ledger.thekada.in/auth/callback` (website)
   - `https://ledger.thekada.in/api/auth/apple/callback` (Android)

Grouping it under the same App ID matters: it makes Apple give one person the same id everywhere, so they reach the same ledger.

Then set:

| Where | What |
| --- | --- |
| Vercel, `NEXT_PUBLIC_APPLE_SERVICES_ID` | the Services ID |
| `mobile/lib/core/config.dart`, `appleServicesId` | the Services ID |

Apple doesn't accept `localhost` as a return URL, so its website and Android sign-in can only be tried on the live domain.

## After setting the ids

Redeploy the website: these settings are read when it is built. Build and release new app versions. Then sign in once with each provider on the website, an iPhone and an Android phone.

Sign-in works on `ledger.thekada.in` only. Other addresses, such as Vercel previews, are refused by Google and Apple unless they are added above.
