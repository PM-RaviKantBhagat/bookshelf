// Generates the Bookshelf Android project (a Trusted Web Activity) from the live site's
// web app manifest. GitHub Actions then compiles and signs it (see .github/workflows/android.yml).
//
// Usage: node build.mjs <site-url> <output-dir> <version-code>
import { TwaGenerator, TwaManifest, ConsoleLog } from '@bubblewrap/core'
import { resolve } from 'node:path'
import Color from 'color'

const site = (process.argv[2] ?? 'https://bookshelf.ravikantbhagat997.workers.dev').replace(/\/$/, '')
const out = resolve(process.argv[3] ?? 'twa')
const versionCode = Number(process.argv[4] ?? 1)

const log = new ConsoleLog('bookshelf')
const manifest = await TwaManifest.fromWebManifest(`${site}/manifest.webmanifest`)

manifest.packageId = 'com.ravikantbhagat.bookshelf'
manifest.host = new URL(site).host
manifest.name = 'Bookshelf'
manifest.launcherName = 'Bookshelf'
manifest.startUrl = '/'
manifest.display = 'standalone'
manifest.themeColor = Color('#5b3fd9')
manifest.navigationColor = Color('#f5f5f9')
manifest.navigationColorDark = Color('#0f0e15')
manifest.navigationDividerColor = Color('#f5f5f9')
manifest.navigationDividerColorDark = Color('#0f0e15')
manifest.backgroundColor = Color('#f5f5f9')
manifest.appVersionName = `1.0.${versionCode}`
manifest.appVersionCode = versionCode
manifest.minSdkVersion = 24 // Android 7.0+, required by the Android browser helper library
manifest.enableNotifications = false
manifest.fallbackType = 'customtabs'
// The real signing key is a GitHub secret; this path is only a placeholder Bubblewrap requires.
manifest.signingKey = { path: resolve('release.keystore'), alias: 'bookshelf' }
manifest.generatorApp = 'bookshelf-ci'

const problems = manifest.validate?.()
if (problems) {
  console.error('Manifest problem:', problems)
  process.exit(1)
}

await new TwaGenerator().createTwaProject(out, manifest, log)
console.log(`Android project created in ${out} (version ${manifest.appVersionName})`)
