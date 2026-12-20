import CoreGraphics
import CoreText
import Foundation
import ImageIO
import PDFKit
import SwiftUI
import UniformTypeIdentifiers

#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

enum ReceiptPDF {
    static func make(_ receipt: Receipt, company: String, logoData: Data?) throws -> URL {
        let width: CGFloat = 164.4 // 58 mm
        let height: CGFloat = 380
        var page = CGRect(x: 0, y: 0, width: width, height: height)
        let data = NSMutableData()
        guard let consumer = CGDataConsumer(data: data as CFMutableData),
              let context = CGContext(consumer: consumer, mediaBox: &page, nil) else {
            throw APIError.server("No se pudo generar el comprobante PDF.")
        }
        context.beginPDFPage(nil)
        context.setFillColor(CGColor(gray: 1, alpha: 1))
        context.fill(page)
        context.setFillColor(CGColor(gray: 0, alpha: 1))
        var y = height - 12
        if let logo = logoImage(logoData) {
            let scale = min(70 / CGFloat(logo.width), 42 / CGFloat(logo.height))
            let logoWidth = CGFloat(logo.width) * scale
            let logoHeight = CGFloat(logo.height) * scale
            context.draw(logo, in: CGRect(x: (width - logoWidth) / 2, y: y - logoHeight,
                                          width: logoWidth, height: logoHeight))
            y -= logoHeight + 8
        }
        func text(_ value: String, size: CGFloat = 8, bold: Bool = false, center: Bool = false, gap: CGFloat = 5) {
            let name = bold ? "Helvetica-Bold" : "Helvetica"
            let font = CTFontCreateWithName(name as CFString, size, nil)
            let attributes: [NSAttributedString.Key: Any] = [NSAttributedString.Key(kCTFontAttributeName as String): font]
            let line = CTLineCreateWithAttributedString(NSAttributedString(string: value, attributes: attributes))
            let lineWidth = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
            context.textPosition = CGPoint(x: center ? max(5, (width - lineWidth) / 2) : 7, y: y)
            CTLineDraw(line, context)
            y -= size + gap
        }
        func rule() {
            y -= 2
            context.setStrokeColor(CGColor(gray: 0, alpha: 1))
            context.setLineWidth(0.5)
            context.move(to: CGPoint(x: 7, y: y))
            context.addLine(to: CGPoint(x: width - 7, y: y))
            context.strokePath()
            y -= 10
        }
        func wrapped(_ label: String, _ value: String, size: CGFloat = 8, bold: Bool = false) {
            var line = "\(label): "
            for word in value.split(separator: " ") {
                let candidate = line.isEmpty ? String(word) : "\(line) \(word)"
                if candidate.count > 30 && !line.isEmpty {
                    text(line, size: size, bold: bold)
                    line = String(word)
                } else { line = candidate }
            }
            if !line.isEmpty { text(line, size: size, bold: bold) }
        }
        text(company.uppercased(), size: 10, bold: true, center: true)
        text("COMPROBANTE DE ABONO", size: 8, bold: true, center: true)
        text("A CRÉDITO", size: 8, bold: true, center: true)
        text("VER 3.2", size: 7, center: true)
        wrapped("CLIENTE", receipt.customer.uppercased(), size: 9, bold: true)
        text("PRÉSTAMO: #\(receipt.loanId)")
        text("CAPITAL: \(receipt.capital.money)")
        text("PAGO: \(receipt.installmentNumber)/\(receipt.installmentCount)", size: 9, bold: true, center: true)
        rule()
        text("SALDO INICIAL: \(receipt.initialBalance.money)")
        text("SALDO ANTERIOR: \(receipt.previousBalance.money)")
        text("ABONO: \(receipt.amount.money)", size: 10, bold: true)
        text("SALDO ACTUAL: \(receipt.currentBalance.money)", size: 9, bold: true)
        wrapped("FORMA DE PAGO", receipt.paymentType.uppercased())
        text("FECHA: \(DateText.show(receipt.date))")
        wrapped("COBRADOR", receipt.collector.uppercased())
        rule()
        drawCode39(receipt.id, context: context, width: width, y: &y)
        text("COB-\(String(format: "%08d", receipt.id))", size: 9, center: true)
        text("GRACIAS POR SU PAGO", size: 8, center: true)
        context.endPDFPage()
        context.closePDF()
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("Cobranza_\(receipt.id).pdf")
        try (data as Data).write(to: url, options: .atomic)
        return url
    }

    private static func logoImage(_ companyData: Data?) -> CGImage? {
        #if os(iOS)
        let fallback = UIImage(named: "BrandIcon")?.pngData()
        #elseif os(macOS)
        let fallback = NSImage(named: "BrandIcon")?.tiffRepresentation
        #endif
        guard let data = companyData ?? fallback,
              let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }

    private static func drawCode39(_ number: Int, context: CGContext, width: CGFloat, y: inout CGFloat) {
        let patterns: [Character: String] = [
            "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn",
            "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw",
            "8": "wnnwnwnnn", "9": "nnwwnnwnn", "*": "nwnnwnwnn"
        ]
        let code = "*\(String(format: "%08d", number))*"
        var bars: [(CGFloat, CGFloat)] = []
        var x: CGFloat = 0
        for char in code {
            guard let pattern = patterns[char] else { continue }
            for (index, character) in pattern.enumerated() {
                let barWidth: CGFloat = character == "w" ? 3 : 1.2
                if index.isMultiple(of: 2) { bars.append((x, barWidth)) }
                x += barWidth
            }
            x += 1.5
        }
        let scale = min(1, (width - 16) / x)
        let left = (width - x * scale) / 2
        context.setFillColor(CGColor(gray: 0, alpha: 1))
        for (offset, barWidth) in bars {
            context.fill(CGRect(x: left + offset * scale, y: y - 29, width: barWidth * scale, height: 28))
        }
        y -= 37
    }
}

extension Double {
    var money: String { formatted(.currency(code: "MXN").locale(Locale(identifier: "es_MX"))) }
}

struct ReceiptPreview: View {
    let url: URL
    var body: some View {
        PDFRepresentable(url: url)
            .navigationTitle("Comprobante PDF")
    }
}

#if os(iOS)
private struct PDFRepresentable: UIViewRepresentable {
    let url: URL
    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.document = PDFDocument(url: url)
        return view
    }
    func updateUIView(_ view: PDFView, context: Context) {}
}
#elseif os(macOS)
private struct PDFRepresentable: NSViewRepresentable {
    let url: URL
    func makeNSView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.document = PDFDocument(url: url)
        return view
    }
    func updateNSView(_ view: PDFView, context: Context) {}
}
#endif

@MainActor
enum ReceiptPrinter {
    static func printFile(_ url: URL) throws {
        #if os(iOS)
        guard UIPrintInteractionController.isPrintingAvailable else {
            throw APIError.server("No hay impresión disponible en este dispositivo. Usa AirPrint o comparte el PDF.")
        }
        let controller = UIPrintInteractionController.shared
        controller.printingItem = url
        controller.present(animated: true, completionHandler: nil)
        #elseif os(macOS)
        guard let document = PDFDocument(url: url) else { throw APIError.server("No se pudo abrir el ticket PDF.") }
        guard let operation = document.printOperation(for: NSPrintInfo.shared,
                                                      scalingMode: PDFPrintScalingMode(rawValue: 0)!,
                                                      autoRotate: false) else {
            throw APIError.server("No se pudo abrir el diálogo de impresión.")
        }
        operation.showsPrintPanel = true
        operation.run()
        #endif
    }
}

#if os(macOS)
@MainActor
enum ReceiptExporter {
    static func save(_ source: URL) throws {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = source.lastPathComponent
        panel.allowedContentTypes = [.pdf]
        guard panel.runModal() == .OK, let destination = panel.url else { return }
        try? FileManager.default.removeItem(at: destination)
        try FileManager.default.copyItem(at: source, to: destination)
    }
}
#endif
