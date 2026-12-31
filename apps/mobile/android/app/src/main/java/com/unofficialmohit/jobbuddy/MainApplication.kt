package com.unofficialmohit.jobbuddy

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactPackage
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.unofficialmohit.jobbuddy.about.AppInfoPackage
import com.unofficialmohit.jobbuddy.about.removeInstalledUpdates
import com.unofficialmohit.jobbuddy.background.BackgroundPackage
import com.unofficialmohit.jobbuddy.look.LookPackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(BackgroundPackage())
          add(AppInfoPackage())
          add(LookPackage())
          // present only in local-mode builds (src/scraper, see app/build.gradle)
          runCatching {
            add(Class.forName("com.unofficialmohit.jobbuddy.scraper.ScraperPackage").getDeclaredConstructor().newInstance() as ReactPackage)
          }
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    removeInstalledUpdates(this)
  }
}
