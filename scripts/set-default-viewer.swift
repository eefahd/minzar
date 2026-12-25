// Set Minzar (or any app) as the default handler for image types.
//
// Uses NSWorkspace.setDefaultApplication, the supported API on modern macOS.
// The older LSSetDefaultRoleHandlerForContentType is deprecated and unreliable
// on recent releases. macOS may show a confirmation prompt — that is expected,
// and is the system asking you, not a failure.
//
//   swift set-default-viewer.swift /Applications/Minzar.app [uti ...]
//
// Types are set one at a time and each is verified afterwards. Firing them
// concurrently looked faster but silently dropped some: the call returned no
// error while LaunchServices kept the previous handler.

import AppKit
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count >= 2 else {
    FileHandle.standardError.write("usage: set-default-viewer.swift <App.app> [uti ...]\n".data(using: .utf8)!)
    exit(2)
}

let appURL = URL(fileURLWithPath: args[1])
guard FileManager.default.fileExists(atPath: appURL.path) else {
    FileHandle.standardError.write("no app at \(appURL.path)\n".data(using: .utf8)!)
    exit(1)
}
let appName = appURL.lastPathComponent

// Types Minzar declares in tauri.conf.json. AVIF is only present on newer
// systems, so an unknown identifier is reported rather than treated as fatal.
let defaultTypes = [
    "public.jpeg", "public.png", "com.compuserve.gif", "org.webmproject.webp",
    "com.microsoft.bmp", "public.tiff", "com.microsoft.ico",
    "public.heic", "public.heif", "public.avif",
]
let types = args.count > 2 ? Array(args.dropFirst(2)) : defaultTypes

/// Apply one type and wait for the system to finish with it.
func assign(_ type: UTType) -> Error? {
    let semaphore = DispatchSemaphore(value: 0)
    var failure: Error?
    NSWorkspace.shared.setDefaultApplication(at: appURL, toOpen: type) { error in
        failure = error
        semaphore.signal()
    }
    if semaphore.wait(timeout: .now() + 20) == .timedOut {
        return NSError(domain: "set-default-viewer", code: 1,
                       userInfo: [NSLocalizedDescriptionKey: "timed out"])
    }
    return failure
}

/// What LaunchServices actually resolves to now — the only answer that counts.
func currentHandler(_ type: UTType) -> String? {
    NSWorkspace.shared.urlForApplication(toOpen: type)?.lastPathComponent
}

var failures: [String] = []

for name in types {
    guard let type = UTType(name) else {
        print("  \(name): not known on this system, skipped")
        continue
    }

    var error = assign(type)
    // One retry: a first attempt occasionally reports success without taking.
    if error == nil, currentHandler(type) != appName {
        error = assign(type)
    }

    let handler = currentHandler(type)
    if handler == appName {
        print("  \(name): ok")
    } else if let error {
        print("  \(name): FAILED — \(error.localizedDescription)")
        failures.append(name)
    } else {
        print("  \(name): FAILED — still opens with \(handler ?? "nothing")")
        failures.append(name)
    }
}

if !failures.isEmpty {
    FileHandle.standardError.write(
        "\n\(failures.count) type(s) did not change: \(failures.joined(separator: ", "))\n"
            .data(using: .utf8)!)
    exit(1)
}
