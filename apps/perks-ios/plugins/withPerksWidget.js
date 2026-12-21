const fs = require("fs");
const path = require("path");
const {
  withDangerousMod,
  withEntitlementsPlist,
  withXcodeProject,
} = require("expo/config-plugins");

const APP_GROUP_ID = "group.com.kchengg1.perks";
const WIDGET_TARGET_NAME = "PerksWidget";
const WIDGET_BUNDLE_SUFFIX = ".PerksWidget";

const WIDGET_INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>Perks</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
  <key>CFBundleShortVersionString</key>
  <string>$(MARKETING_VERSION)</string>
  <key>CFBundleVersion</key>
  <string>$(CURRENT_PROJECT_VERSION)</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;

const WIDGET_ENTITLEMENTS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${APP_GROUP_ID}</string>
  </array>
</dict>
</plist>
`;

const BRIDGE_SWIFT = `import Foundation
import WidgetKit

@objc(PerksWidgetBridge)
class PerksWidgetBridge: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc func saveSnapshot(_ jsonString: String) {
    guard let defaults = UserDefaults(suiteName: "${APP_GROUP_ID}") else { return }
    defaults.set(jsonString, forKey: "perks_widget_snapshot")
    defaults.synchronize()
    if #available(iOS 14.0, *) {
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
`;

const BRIDGE_OBJC = `#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(PerksWidgetBridge, NSObject)
RCT_EXTERN_METHOD(saveSnapshot:(NSString *)jsonString)
@end
`;

function withAppGroupEntitlement(config) {
  return withEntitlementsPlist(config, (mod) => {
    const groups = Array.isArray(mod.modResults["com.apple.security.application-groups"])
      ? mod.modResults["com.apple.security.application-groups"]
      : [];
    if (!groups.includes(APP_GROUP_ID)) {
      groups.push(APP_GROUP_ID);
    }
    mod.modResults["com.apple.security.application-groups"] = groups;
    return mod;
  });
}

function withWidgetFiles(config) {
  return withDangerousMod(config, [
    "ios",
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const iosRoot = mod.modRequest.platformProjectRoot;
      const appName = mod.modRequest.projectName || "Perks";

      const widgetSource = path.join(projectRoot, "widgets", "PerksWidget.swift");
      const widgetDestDir = path.join(iosRoot, WIDGET_TARGET_NAME);
      fs.mkdirSync(widgetDestDir, { recursive: true });

      if (fs.existsSync(widgetSource)) {
        fs.copyFileSync(widgetSource, path.join(widgetDestDir, "PerksWidget.swift"));
      }
      fs.writeFileSync(path.join(widgetDestDir, "Info.plist"), WIDGET_INFO_PLIST, "utf8");
      fs.writeFileSync(
        path.join(widgetDestDir, `${WIDGET_TARGET_NAME}.entitlements`),
        WIDGET_ENTITLEMENTS,
        "utf8",
      );

      // Write the minimal React Native native bridge into the host app target folder
      const appDir = path.join(iosRoot, appName);
      if (fs.existsSync(appDir)) {
        fs.writeFileSync(path.join(appDir, "PerksWidgetBridge.swift"), BRIDGE_SWIFT, "utf8");
        fs.writeFileSync(path.join(appDir, "PerksWidgetBridge.m"), BRIDGE_OBJC, "utf8");
      }

      return mod;
    },
  ]);
}

function withWidgetXcodeTarget(config) {
  return withXcodeProject(config, (mod) => {
    const xcodeProject = mod.modResults;
    const bundleId = (config.ios && config.ios.bundleIdentifier) || "com.kchengg1.perks";
    const widgetBundleId = `${bundleId}${WIDGET_BUNDLE_SUFFIX}`;
    const appName = mod.modRequest.projectName || "Perks";

    const existingTargets = xcodeProject.pbxNativeTargetSection() || {};
    const alreadyExists = Object.values(existingTargets).some(
      (t) =>
        t &&
        typeof t === "object" &&
        (t.name === WIDGET_TARGET_NAME || t.name === `"${WIDGET_TARGET_NAME}"`),
    );

    if (!alreadyExists) {
      const target = xcodeProject.addTarget(
        WIDGET_TARGET_NAME,
        "app_extension",
        WIDGET_TARGET_NAME,
        widgetBundleId,
      );

      const group = xcodeProject.addPbxGroup(
        ["PerksWidget.swift", "Info.plist", `${WIDGET_TARGET_NAME}.entitlements`],
        WIDGET_TARGET_NAME,
        WIDGET_TARGET_NAME,
      );

      const mainGroupId = xcodeProject.getFirstProject().firstProject.mainGroup;
      xcodeProject.addToPbxGroup(group.uuid, mainGroupId);

      xcodeProject.addBuildPhase(
        [`${WIDGET_TARGET_NAME}/PerksWidget.swift`],
        "PBXSourcesBuildPhase",
        "Sources",
        target.uuid,
      );
      xcodeProject.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
      xcodeProject.addBuildPhase(
        ["WidgetKit.framework", "SwiftUI.framework"],
        "PBXFrameworksBuildPhase",
        "Frameworks",
        target.uuid,
      );

      const configurations = xcodeProject.pbxXCBuildConfigurationSection() || {};
      for (const key of Object.keys(configurations)) {
        const cfg = configurations[key];
        if (!cfg || typeof cfg !== "object" || !cfg.buildSettings) continue;
        if (
          cfg.buildSettings.PRODUCT_BUNDLE_IDENTIFIER === `"${widgetBundleId}"` ||
          cfg.buildSettings.PRODUCT_BUNDLE_IDENTIFIER === widgetBundleId
        ) {
          cfg.buildSettings.SWIFT_VERSION = "5.0";
          cfg.buildSettings.IPHONEOS_DEPLOYMENT_TARGET = "16.0";
          cfg.buildSettings.CODE_SIGN_ENTITLEMENTS = `"${WIDGET_TARGET_NAME}/${WIDGET_TARGET_NAME}.entitlements"`;
          cfg.buildSettings.INFOPLIST_FILE = `"${WIDGET_TARGET_NAME}/Info.plist"`;
          cfg.buildSettings.TARGETED_DEVICE_FAMILY = `"1,2"`;
          cfg.buildSettings.SKIP_INSTALL = "YES";
        }
      }
    }

    // Register bridge files on the main app target if present
    const mainTarget = xcodeProject.getFirstTarget();
    const appGroupKey = xcodeProject.findPBXGroupKey({ name: appName });
    if (mainTarget && appGroupKey) {
      for (const fileName of ["PerksWidgetBridge.swift", "PerksWidgetBridge.m"]) {
        const relPath = `${appName}/${fileName}`;
        if (!xcodeProject.hasFile(relPath)) {
          xcodeProject.addSourceFile(relPath, { target: mainTarget.uuid }, appGroupKey);
        }
      }
    }

    return mod;
  });
}

function withPerksWidget(config) {
  let next = withAppGroupEntitlement(config);
  next = withWidgetFiles(next);
  next = withWidgetXcodeTarget(next);
  return next;
}

module.exports = withPerksWidget;
