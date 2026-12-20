# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# --- R8 (release builds) ---
# The app's own classes: React Native modules, the background service and the Python bridge (Python calls
# these by name, which R8 cannot see).
-keep class com.unofficialmohit.jobbuddy.** { *; }

# Embedded Node.js: JNI calls into these classes by name
-keep class com.janeasystems.** { *; }

# Native modules reached through JNI or reflection
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.margelo.nitro.** { *; }
-keep class com.mrousavy.mmkv.** { *; }
-keep class com.tencent.mmkv.** { *; }
-keep class com.swmansion.** { *; }
-keep class com.th3rdwave.safeareacontext.** { *; }
-keep class com.reactnativecommunity.webview.** { *; }
-keep class com.horcrux.svg.** { *; }
-keep class com.reactnativekeyboardcontroller.** { *; }
-keep class com.drpogodin.reactnativefs.** { *; }
-keep class com.reactnativedocumentpicker.** { *; }
-keep class com.chaquo.python.** { *; }

# Kotlin metadata and annotations used by React Native's codegen
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-dontwarn com.facebook.**
-dontwarn com.chaquo.python.**
