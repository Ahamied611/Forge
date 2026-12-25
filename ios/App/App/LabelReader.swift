import Capacitor
import UIKit
import Vision

/// Finds the lines of text in a photo with Apple's own text recognition. It runs on the phone: the photo is not sent or kept.
@objc(LabelReader)
class LabelReader: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LabelReader"
    let jsName = "LabelReader"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)]

    @objc func read(_ call: CAPPluginCall) {
        guard let data = Data(base64Encoded: call.getString("image") ?? ""), let image = UIImage(data: data)?.cgImage else {
            return call.reject("That photo could not be read")
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.usesLanguageCorrection = false // it would turn numbers and units into words
            do {
                try VNImageRequestHandler(cgImage: image).perform([request])
            } catch {
                return call.reject("That photo could not be read", nil, error)
            }
            let width = Double(image.width), height = Double(image.height)
            // Vision measures from the bottom left in parts of the photo; the app wants pixels from the top left.
            let lines: [[String: Any]] = (request.results ?? []).compactMap { found in
                guard let text = found.topCandidates(1).first?.string else { return nil }
                return [
                    "text": text,
                    "x": Double(found.topLeft.x) * width,
                    "y": (1 - Double(found.topLeft.y)) * height,
                    "w": Double(found.topRight.x - found.topLeft.x) * width,
                    "h": Double(found.topLeft.y - found.bottomLeft.y) * height,
                    "rise": Double(found.topLeft.y - found.topRight.y) * height
                ]
            }
            call.resolve(["lines": lines])
        }
    }
}
