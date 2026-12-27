// Settings → About app: which build this is. JBBuiltAt and JBCommit come from build settings the release
// workflow passes; a local build leaves them empty. (Installing an update from inside the app is Android only.)
#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>
#import <sys/utsname.h>

@interface JobBuddyAppInfo : NSObject <RCTBridgeModule>
@end

@implementation JobBuddyAppInfo

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup { return NO; }

RCT_EXPORT_METHOD(info:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  NSDictionary *plist = [NSBundle mainBundle].infoDictionary;
  struct utsname machine;
  uname(&machine);
#ifdef DEBUG
  BOOL debug = YES;
#else
  BOOL debug = NO;
#endif
  resolve(@{
    @"version": plist[@"CFBundleShortVersionString"] ?: @"",
    @"build": plist[@"CFBundleVersion"] ?: @"",
    @"builtAt": @([plist[@"JBBuiltAt"] doubleValue] * 1000),
    @"commit": plist[@"JBCommit"] ?: @"",
    @"debug": @(debug),
    @"model": @(machine.machine),
  });
}

@end
