// Embedded Python for the scraper worker (apps/scraper), local API mode only.
// Compiled only when ios/Python/Python.xcframework is vendored (scripts/ios-python.sh); otherwise start() rejects
// and the JS side starts the API without the scraper.
#import <React/RCTBridgeModule.h>
#import <Foundation/Foundation.h>

#if __has_include(<Python/Python.h>)
#define JB_HAS_PYTHON 1
#import <Python/Python.h>
#endif

@interface JobBuddyScraper : NSObject <RCTBridgeModule>
@end

@implementation JobBuddyScraper

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup { return NO; }

- (dispatch_queue_t)methodQueue {
  return dispatch_queue_create("jobbuddy.scraper", DISPATCH_QUEUE_SERIAL);
}

#ifdef JB_HAS_PYTHON

static BOOL pythonStarted = NO;
static int startedPort = 0;

/// Initialises the interpreter once, with its home inside the app bundle (laid out by the "Process Python
/// libraries" build phase: python/lib/python3.x, app, app_packages).
static NSString *initPython(void) {
  if (pythonStarted) return nil;
  NSString *resources = [[NSBundle mainBundle] resourcePath];
  NSString *home = [resources stringByAppendingPathComponent:@"python"];
  NSString *lib = [home stringByAppendingPathComponent:@"lib"];
  BOOL hasStdlib = NO;
  for (NSString *name in [[NSFileManager defaultManager] contentsOfDirectoryAtPath:lib error:nil]) {
    if ([name hasPrefix:@"python3."]) { hasStdlib = YES; break; }
  }
  if (!hasStdlib) return @"The Python standard library is missing from the app bundle.";

  // the interpreter has no system CA store: use the bundled certifi bundle for HTTPS
  NSString *ca = [resources stringByAppendingPathComponent:@"app_packages/certifi/cacert.pem"];
  if ([[NSFileManager defaultManager] fileExistsAtPath:ca]) setenv("SSL_CERT_FILE", ca.UTF8String, 1);
  // Scrapy's OpenSSL is built without the outdated algorithms: do not look for them, or it logs an error at each start
  setenv("CRYPTOGRAPHY_OPENSSL_NO_LEGACY", "1", 1);

  PyStatus status;
  PyPreConfig preconfig;
  PyPreConfig_InitIsolatedConfig(&preconfig);
  preconfig.utf8_mode = 1;
  status = Py_PreInitialize(&preconfig);
  if (PyStatus_Exception(status)) return @"Python pre-initialisation failed.";

  PyConfig config;
  PyConfig_InitIsolatedConfig(&config);
  config.write_bytecode = 0;
  config.buffered_stdio = 0;
  config.install_signal_handlers = 0;
  status = PyConfig_SetBytesString(&config, &config.home, home.UTF8String);
  if (PyStatus_Exception(status)) { PyConfig_Clear(&config); return @"Python home could not be set."; }
  status = PyConfig_Read(&config);
  if (PyStatus_Exception(status)) { PyConfig_Clear(&config); return @"Python configuration could not be read."; }

  status = Py_InitializeFromConfig(&config);
  PyConfig_Clear(&config);
  if (PyStatus_Exception(status)) {
    NSLog(@"[scraper] Python init: %s", status.err_msg ?: "unknown");
    return @"Python could not start.";
  }
  pythonStarted = YES;
  // the app's own code and its dependencies sit next to the standard library inside the bundle
  for (NSString *name in @[@"app_packages", @"app"]) {
    NSString *dir = [resources stringByAppendingPathComponent:name];
    PyObject *path = PySys_GetObject("path");
    PyObject *entry = PyUnicode_FromString(dir.UTF8String);
    if (path && entry) PyList_Insert(path, 0, entry);
    Py_XDECREF(entry);
  }
  PyEval_SaveThread();  // release the GIL: the worker's thread and later calls take it with PyGILState_Ensure
  return nil;
}

/// Logs and clears the pending Python exception.
static void logPythonError(void) {
  PyObject *type = NULL, *value = NULL, *trace = NULL;
  PyErr_Fetch(&type, &value, &trace);
  PyObject *text = value ? PyObject_Str(value) : NULL;
  const char *message = text ? PyUnicode_AsUTF8(text) : NULL;
  NSLog(@"[scraper] Python error: %s", message ?: "unknown");
  Py_XDECREF(text); Py_XDECREF(type); Py_XDECREF(value); Py_XDECREF(trace);
  PyErr_Clear();
}

static NSString *startServer(int port, NSString *token) {
  PyGILState_STATE gil = PyGILState_Ensure();
  NSString *error = nil;
  PyObject *module = PyImport_ImportModule("jobbuddy_scraper.server");
  if (!module) {
    logPythonError();
    error = @"jobbuddy_scraper could not be imported.";
  } else {
    PyObject *result = PyObject_CallMethod(module, "start", "(is)", port, token.UTF8String);
    Py_DECREF(module);
    if (!result) {
      logPythonError();
      error = @"jobbuddy_scraper.server.start failed.";
    } else Py_DECREF(result);
  }
  PyGILState_Release(gil);
  return error;
}

static BOOL waitForHealth(int port) {
  NSURL *url = [NSURL URLWithString:[NSString stringWithFormat:@"http://127.0.0.1:%d/v1/health", port]];
  NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:10];
  while ([deadline timeIntervalSinceNow] > 0) {
    dispatch_semaphore_t sem = dispatch_semaphore_create(0);
    __block BOOL ok = NO;
    NSURLRequest *req = [NSURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:1];
    [[[NSURLSession sharedSession] dataTaskWithRequest:req
                                     completionHandler:^(NSData *d, NSURLResponse *r, NSError *e) {
      ok = e == nil && [(NSHTTPURLResponse *)r statusCode] == 200;
      dispatch_semaphore_signal(sem);
    }] resume];
    dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);
    if (ok) return YES;
    [NSThread sleepForTimeInterval:0.25];
  }
  return NO;
}

#endif

RCT_REMAP_METHOD(start,
                 startWithPort:(nonnull NSNumber *)port
                 token:(NSString *)token
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject) {
#ifdef JB_HAS_PYTHON
  int p = port.intValue;
  NSLog(@"[scraper] starting the Python worker on 127.0.0.1:%d", p);
  NSString *error = initPython();
  if (!error && startedPort != p) {
    error = startServer(p, token);
    if (!error) startedPort = p;
  }
  if (error) { NSLog(@"[scraper] not started: %@", error); reject(@"scraper_failed", error, nil); return; }
  if (waitForHealth(p)) {
    NSLog(@"[scraper] Python worker listening on 127.0.0.1:%d", p);
    resolve(@YES);
  } else reject(@"scraper_timeout", @"The scraper did not answer in time.", nil);
#else
  reject(@"scraper_unavailable", @"This build has no embedded Python (run scripts/ios-python.sh).", nil);
#endif
}

@end
