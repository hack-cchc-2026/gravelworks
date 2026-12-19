// OCR local de una página PDF en macOS. Las cajas de texto no son extremos de cotas.
import AppKit
import Foundation
import PDFKit
import Vision

struct OCRToken: Encodable {
    let text: String
    let confidence: Float
    let box: [Double] // x, y, width, height normalizados; origen superior izquierdo
}

struct OCRPage: Encodable {
    let page: Int
    let width_px: Int
    let height_px: Int
    let tokens: [OCRToken]
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(2)
}

let args = CommandLine.arguments
guard (3...4).contains(args.count), let number = Int(args[2]), number > 0 else {
    fail("Uso: swift backend/pdf_ocr.swift archivo.pdf página [lado_largo_px]")
}
let longSide = args.count == 4 ? (Int(args[3]) ?? 0) : 3000
guard (256...6000).contains(longSide) else { fail("lado_largo_px debe estar entre 256 y 6000") }
guard let doc = PDFDocument(url: URL(fileURLWithPath: args[1])),
      let page = doc.page(at: number - 1) else {
    fail("No se pudo abrir la página solicitada")
}
let bounds = page.bounds(for: .cropBox)
let swapped = abs(page.rotation % 180) == 90
let width = swapped ? bounds.height : bounds.width
let height = swapped ? bounds.width : bounds.height
guard width.isFinite, height.isFinite, width > 0, height > 0 else { fail("Página de tamaño inválido") }
let factor = CGFloat(longSide) / max(width, height)
let thumbnail = page.thumbnail(of: NSSize(width: max(1, (width * factor).rounded()),
                                         height: max(1, (height * factor).rounded())), for: .cropBox)
var proposed = CGRect(origin: .zero, size: thumbnail.size)
guard let image = thumbnail.cgImage(forProposedRect: &proposed, context: nil, hints: nil) else {
    fail("No se pudo renderizar el PDF")
}
let recognition = VNRecognizeTextRequest()
recognition.recognitionLevel = .accurate
recognition.usesLanguageCorrection = false

do {
    try VNImageRequestHandler(cgImage: image, orientation: .up).perform([recognition])
    let tokens = (recognition.results ?? []).compactMap { observation -> OCRToken? in
        guard let candidate = observation.topCandidates(1).first else { return nil }
        let r = observation.boundingBox
        return OCRToken(text: candidate.string, confidence: candidate.confidence,
                        box: [r.minX, 1 - r.maxY, r.width, r.height])
    }
    let result = OCRPage(page: number, width_px: image.width, height_px: image.height, tokens: tokens)
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    let data = try encoder.encode(result)
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
} catch {
    fail("No se pudo ejecutar OCR: \(error.localizedDescription)")
}
