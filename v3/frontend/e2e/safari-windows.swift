import CoreGraphics
import Foundation
let opts = CGWindowListOption(arrayLiteral: .optionOnScreenOnly, .excludeDesktopElements)
if let list = CGWindowListCopyWindowInfo(opts, kCGNullWindowID) as? [[String: Any]] {
  for w in list where (w[kCGWindowOwnerName as String] as? String) == "Safari" {
    let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
    print(w[kCGWindowNumber as String] ?? "", w[kCGWindowName as String] ?? "", b["X"] ?? "", b["Y"] ?? "", b["Width"] ?? "", b["Height"] ?? "", w[kCGWindowLayer as String] ?? "")
  }
}
