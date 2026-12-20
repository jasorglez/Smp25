#!/usr/bin/env python3
"""Generate the Xcode project with only Python's standard library."""

from hashlib import sha1
from pathlib import Path
import plistlib


ROOT = Path(__file__).resolve().parent
PROJECT = ROOT / "BICobranza.xcodeproj" / "project.pbxproj"
SOURCES = ["BICobranzaApp.swift", "AppModel.swift", "LocationProvider.swift", "ReceiptPDF.swift", "Screens.swift"]
objects = {}


def key(name: str) -> str:
    return sha1(name.encode()).hexdigest()[:24].upper()


def put(identifier: str, **values):
    objects[key(identifier)] = values
    return key(identifier)


products = put("Products", isa="PBXGroup", children=[key("iOS Product"), key("Mac Product")],
               name="Products", sourceTree="<group>")
source_group = put("Sources", isa="PBXGroup",
                   children=[key(f"File {file}") for file in SOURCES]
                   + [key("Assets File"), key("Info File")],
                   path="BICobranza", sourceTree="<group>")
root_group = put("Root", isa="PBXGroup", children=[source_group, products], sourceTree="<group>")

for file in SOURCES:
    put(f"File {file}", isa="PBXFileReference", lastKnownFileType="sourcecode.swift",
        path=file, sourceTree="<group>")
put("Assets File", isa="PBXFileReference", lastKnownFileType="folder.assetcatalog",
    path="Resources/Assets.xcassets", sourceTree="<group>")
put("Info File", isa="PBXFileReference", lastKnownFileType="text.plist.xml",
    path="Info.plist", sourceTree="<group>")
put("iOS Product", isa="PBXFileReference", explicitFileType="wrapper.application",
    path="BICobranzaIOS.app", sourceTree="BUILT_PRODUCTS_DIR")
put("Mac Product", isa="PBXFileReference", explicitFileType="wrapper.application",
    path="BICobranzaMac.app", sourceTree="BUILT_PRODUCTS_DIR")

for platform in ("iOS", "Mac"):
    for file in SOURCES:
        put(f"{platform} Build {file}", isa="PBXBuildFile", fileRef=key(f"File {file}"))
    put(f"{platform} Build Assets", isa="PBXBuildFile", fileRef=key("Assets File"))
    put(f"{platform} Sources", isa="PBXSourcesBuildPhase", buildActionMask=2147483647,
        files=[key(f"{platform} Build {file}") for file in SOURCES], runOnlyForDeploymentPostprocessing=0)
    put(f"{platform} Resources", isa="PBXResourcesBuildPhase", buildActionMask=2147483647,
        files=[key(f"{platform} Build Assets")], runOnlyForDeploymentPostprocessing=0)
    put(f"{platform} Frameworks", isa="PBXFrameworksBuildPhase", buildActionMask=2147483647,
        files=[], runOnlyForDeploymentPostprocessing=0)

    config_ids = []
    for configuration in ("Debug", "Release"):
        settings = {
            "CODE_SIGN_STYLE": "Automatic",
            "CURRENT_PROJECT_VERSION": "1",
            "ASSETCATALOG_COMPILER_APPICON_NAME": "AppIcon",
            "GENERATE_INFOPLIST_FILE": "NO",
            "INFOPLIST_FILE": "BICobranza/Info.plist",
            "MARKETING_VERSION": "0.1.0",
            "PRODUCT_NAME": "BICobranzaIOS" if platform == "iOS" else "BICobranzaMac",
            "PRODUCT_BUNDLE_IDENTIFIER": "mx.biapp.cobranza.ios" if platform == "iOS" else "mx.biapp.cobranza.macos",
            "SWIFT_VERSION": "5.0",
            "SDKROOT": "iphoneos" if platform == "iOS" else "macosx",
        }
        if platform == "iOS":
            settings.update(IPHONEOS_DEPLOYMENT_TARGET="16.0", TARGETED_DEVICE_FAMILY="1,2",
                            SUPPORTED_PLATFORMS="iphoneos iphonesimulator")
        else:
            settings.update(MACOSX_DEPLOYMENT_TARGET="12.0", SUPPORTED_PLATFORMS="macosx",
                            ENABLE_APP_SANDBOX="NO")
        config_ids.append(put(f"{platform} {configuration}", isa="XCBuildConfiguration",
                              buildSettings=settings, name=configuration))
    config_list = put(f"{platform} Configurations", isa="XCConfigurationList",
                      buildConfigurations=config_ids, defaultConfigurationIsVisible=0,
                      defaultConfigurationName="Release")
    put(f"{platform} Target", isa="PBXNativeTarget", buildConfigurationList=config_list,
        buildPhases=[key(f"{platform} Sources"), key(f"{platform} Frameworks"), key(f"{platform} Resources")],
        buildRules=[], dependencies=[], name="BI Cobranza iOS" if platform == "iOS" else "BI Cobranza Mac",
        productName="BICobranzaIOS" if platform == "iOS" else "BICobranzaMac",
        productReference=key("iOS Product") if platform == "iOS" else key("Mac Product"),
        productType="com.apple.product-type.application")

project_configs = []
for configuration in ("Debug", "Release"):
    settings = {"CLANG_ENABLE_MODULES": "YES", "SWIFT_VERSION": "5.0",
                "SWIFT_OPTIMIZATION_LEVEL": "-Onone" if configuration == "Debug" else "-O"}
    project_configs.append(put(f"Project {configuration}", isa="XCBuildConfiguration",
                               buildSettings=settings, name=configuration))
project_config_list = put("Project Configurations", isa="XCConfigurationList",
                          buildConfigurations=project_configs, defaultConfigurationIsVisible=0,
                          defaultConfigurationName="Release")
project = put("Project", isa="PBXProject", attributes={"BuildIndependentTargetsInParallel": "YES",
                                                         "LastUpgradeCheck": "1420"},
              buildConfigurationList=project_config_list, compatibilityVersion="Xcode 14.0",
              developmentRegion="es", hasScannedForEncodings=0, knownRegions=["es", "en", "Base"],
              mainGroup=root_group, productRefGroup=products, projectDirPath="", projectRoot="",
              targets=[key("iOS Target"), key("Mac Target")])

PROJECT.parent.mkdir(parents=True, exist_ok=True)
with PROJECT.open("wb") as output:
    plistlib.dump({"archiveVersion": "1", "classes": {}, "objectVersion": "56",
                   "objects": objects, "rootObject": project}, output)
print(PROJECT)
