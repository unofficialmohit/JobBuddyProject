#!/usr/bin/env ruby
# Idempotent Xcode wiring for the embedded Python, needed once and after a change here (run after
# scripts/ios-python.sh, before `pod install`).
# Uses the xcodeproj gem that ships with CocoaPods:   ruby scripts/ios-python-xcode.rb
# It adds to the JobBuddy target: JobBuddyScraper.m, Python.xcframework (linked + embedded), and a
# "Process Python libraries" build phase that copies the standard library, app and app_packages into the app
# and signs the native modules.
begin
  require 'xcodeproj'
rescue LoadError
  abort 'The xcodeproj gem is missing (it comes with CocoaPods). See the Embedded scraper section of CODE_GUIDE.md.'
end

root = File.expand_path('..', __dir__)
project_path = File.join(root, 'ios', 'JobBuddy.xcodeproj')
unless File.directory?(File.join(root, 'ios', 'Python', 'Python.xcframework'))
  abort 'Run scripts/ios-python.sh first (ios/Python/Python.xcframework is missing).'
end

project = Xcodeproj::Project.open(project_path)
target = project.targets.find { |t| t.name == 'JobBuddy' } or abort 'Target JobBuddy not found.'
group = project.main_group['JobBuddy']

unless group.files.any? { |f| f.path.end_with?('JobBuddyScraper.m') }
  # the JobBuddy group has no path of its own, so the file reference carries the folder
  ref = group.new_file(group.path ? 'JobBuddyScraper.m' : 'JobBuddy/JobBuddyScraper.m')
  target.source_build_phase.add_file_reference(ref)
end

python_group = project.main_group['Python'] || project.main_group.new_group('Python', 'Python')
unless python_group.files.any? { |f| f.path == 'Python.xcframework' }
  fw = python_group.new_file('Python.xcframework')
  target.frameworks_build_phase.add_file_reference(fw)
  embed = target.copy_files_build_phases.find { |p| p.symbol_dst_subfolder_spec == :frameworks } ||
          target.new_copy_files_build_phase('Embed Frameworks').tap { |p| p.symbol_dst_subfolder_spec = :frameworks }
  bf = embed.add_file_reference(fw)
  bf.settings = { 'ATTRIBUTES' => %w[CodeSignOnCopy RemoveHeadersOnCopy] }
end

phase = target.shell_script_build_phases.find { |p| p.name == 'Process Python libraries' } ||
        target.new_shell_script_build_phase('Process Python libraries')
phase.shell_path = '/bin/bash'
# app and app_packages hold jobbuddy_scraper and its dependencies; install_python also converts and signs .so files
phase.shell_script = <<~SH
  set -e
  PY="$PROJECT_DIR/Python"
  # the iPhone's own set has Scrapy, whose native modules do not load in the simulator
  PACKAGES="$PY/app_packages.$PLATFORM_NAME"
  [ -d "$PACKAGES" ] || PACKAGES="$PY/app_packages"
  rsync -a --delete "$PY/app/" "$CODESIGNING_FOLDER_PATH/app/"
  rsync -a --delete "$PACKAGES/" "$CODESIGNING_FOLDER_PATH/app_packages/"
  # unsigned CI builds: sign the native modules ad hoc (sideloading re-signs the app)
  export EXPANDED_CODE_SIGN_IDENTITY="${EXPANDED_CODE_SIGN_IDENTITY:--}"
  source "$PY/Python.xcframework/build/utils.sh"
  install_python Python/Python.xcframework app app_packages
SH
phase.always_out_of_date = '1'

# Python's C extension modules need these; a user script phase must be allowed to write into the app bundle
target.build_configurations.each do |c|
  c.build_settings['ENABLE_USER_SCRIPT_SANDBOXING'] = 'NO'
  c.build_settings['ENABLE_BITCODE'] = 'NO'
end
project.save
puts '✔ Xcode project updated. Now: cd ios && pod install, then build in Xcode.'
