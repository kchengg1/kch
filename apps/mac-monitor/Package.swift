// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "MacMonitor",
    platforms: [
        .macOS(.v14),
    ],
    products: [
        .library(
            name: "MacMonitorCore",
            targets: ["MacMonitorCore"]
        ),
        .executable(
            name: "MacMonitor",
            targets: ["MacMonitor"]
        ),
    ],
    targets: [
        .target(
            name: "MacMonitorCore",
            path: "Sources/MacMonitorCore"
        ),
        .executableTarget(
            name: "MacMonitor",
            dependencies: ["MacMonitorCore"],
            path: "Sources/MacMonitor"
        ),
        .testTarget(
            name: "MacMonitorCoreTests",
            dependencies: ["MacMonitorCore"],
            path: "Tests/MacMonitorCoreTests"
        ),
    ]
)
