import Foundation
import ImageIO
import Security

typealias JSONMap = [String: Any]

extension Dictionary where Key == String, Value == Any {
    func text(_ keys: String...) -> String {
        for key in keys {
            if let value = self[key] as? String, !value.isEmpty, value != "null" { return value }
            if let value = self[key] as? NSNumber { return value.stringValue }
        }
        return ""
    }

    func int(_ keys: String...) -> Int {
        for key in keys {
            if let value = self[key] as? NSNumber { return value.intValue }
            if let value = self[key] as? String, let number = Int(value) { return number }
        }
        return 0
    }

    func amount(_ keys: String...) -> Double {
        for key in keys {
            if let value = self[key] as? NSNumber { return value.doubleValue }
            if let value = self[key] as? String, let number = Double(value) { return number }
        }
        return 0
    }

    func object(_ key: String) -> JSONMap { self[key] as? JSONMap ?? [:] }
    func rows(_ key: String) -> [JSONMap] { self[key] as? [JSONMap] ?? [] }
}

enum APIError: LocalizedError {
    case invalidResponse
    case server(String)
    case missingSession
    case missingLocation

    var errorDescription: String? {
        switch self {
        case .invalidResponse: return "El servidor devolvió una respuesta no válida."
        case .server(let message): return message
        case .missingSession: return "Inicia sesión para continuar."
        case .missingLocation: return "Activa la ubicación para registrar el abono."
        }
    }
}

struct APIClient {
    static let administration = URL(string: "https://endpoints.biapp.com.mx/administration/api")!
    static let security = URL(string: "https://endpoints.biapp.com.mx/api")!
    static let smp = URL(string: "https://endpoints.biapp.com.mx/smp/api")!
    static let telegram = URL(string: "https://endpoints.biapp.com.mx/telegram/api")!

    func request(base: URL, path: String, token: String? = nil, method: String = "GET",
                 query: [URLQueryItem] = [], body: JSONMap? = nil) async throws -> Any {
        guard var components = URLComponents(url: base.appendingPathComponent(path), resolvingAgainstBaseURL: false) else {
            throw APIError.invalidResponse
        }
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else { throw APIError.invalidResponse }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 25
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.invalidResponse }
        let parsed: Any = data.isEmpty ? [:] : (try? JSONSerialization.jsonObject(with: data)) ?? [:]
        if !(200...299).contains(http.statusCode) {
            let detail = (parsed as? JSONMap)?.text("message", "title", "error") ?? ""
            throw APIError.server("\(detail.isEmpty ? "No se pudo completar la solicitud." : detail) (HTTP \(http.statusCode))")
        }
        return parsed
    }

    func rows(_ value: Any) -> [JSONMap] {
        if let rows = value as? [JSONMap] { return rows }
        let result = value as? JSONMap ?? [:]
        return result.rows("data").isEmpty ? result.rows("items") : result.rows("data")
    }
}

struct Customer: Identifiable {
    let id: Int
    let name: String
    let phone: String
    let code: String

    init(_ data: JSONMap) {
        id = data.int("id")
        name = data.text("nameContact", "namecontact", "company", "name", "cliente")
        phone = data.text("phone", "mobile")
        code = data.text("codigo", "id")
    }
}

struct Installment: Identifiable {
    let id: Int
    let loanId: Int
    let number: Int
    let dueDate: String
    let scheduled: Double
    let applied: Double
    let payments: [JSONMap]
    var remaining: Double { max(0, scheduled - applied) }

    init(_ data: JSONMap) {
        id = data.int("id")
        loanId = data.int("idPrestamo")
        number = data.int("numeroCuota")
        dueDate = data.text("fechaProgramada")
        scheduled = data.amount("montoProgramado")
        applied = data.amount("montoAplicado")
        payments = data.rows("abonos")
    }
}

struct Loan: Identifiable {
    let id: Int
    let customerId: Int
    let capital: Double
    let interest: Double
    let installments: [Installment]
    let active: Bool
    var remaining: Double { installments.reduce(0) { $0 + $1.remaining } }

    init(_ data: JSONMap) {
        id = data.int("id")
        customerId = data.int("idCustomer")
        capital = data.amount("montoTotal")
        interest = data.amount("montoInteresTotal", "totalInteres")
        installments = data.rows("cuotas").map(Installment.init)
        active = data["active"] as? Bool ?? true
    }
}

struct PaymentType: Identifiable {
    let id: Int
    let name: String
    init(_ data: JSONMap) {
        id = data.int("id")
        name = data.text("description", "name")
    }
}

struct CollectorSession {
    let token: String
    let email: String
    let userId: Int
    let companyId: Int
    let collectorName: String
    let companyName: String
    let companyLogo: Data?
}

struct HistoryItem: Identifiable {
    let id: Int
    let customerId: Int
    let loanId: Int
    let installmentId: Int
    let installmentNumber: Int
    let customer: String
    let date: String
    let amount: Double
    let paymentTypeId: Int

    init(_ data: JSONMap) {
        id = data.int("id")
        customerId = data.int("idCustomer")
        loanId = data.int("idPrestamo")
        installmentId = data.int("idCuota")
        installmentNumber = data.int("numeroCuota")
        customer = data.text("cliente")
        date = data.text("fechaPago")
        amount = data.amount("monto")
        paymentTypeId = data.int("idTipoPago")
    }
}

struct HistoryPage {
    let items: [HistoryItem]
    let total: Int
    let totalAmount: Double
}

struct Receipt: Identifiable {
    let id: Int
    let customer: String
    let loanId: Int
    let installmentNumber: Int
    let installmentCount: Int
    let capital: Double
    let interest: Double
    let initialBalance: Double
    let previousBalance: Double
    let amount: Double
    let currentBalance: Double
    let paymentType: String
    let date: String
    let collector: String
}

enum DateText {
    static let iso = DateFormatter.make("yyyy-MM-dd")
    static let display = DateFormatter.make("dd/MM/yyyy")
    static func show(_ value: String) -> String {
        guard let date = iso.date(from: String(value.prefix(10))) else { return value }
        return display.string(from: date)
    }
}

private extension DateFormatter {
    static func make(_ format: String) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "es_MX")
        formatter.timeZone = .current
        formatter.dateFormat = format
        return formatter
    }
}

enum TokenStore {
    private static let account = "collector-session"
    private static let service = "mx.biapp.cobranza.apple"

    static func read() -> (String, String)? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account,
                                    kSecReturnData as String: true,
                                    kSecMatchLimit as String: kSecMatchLimitOne]
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data,
              let values = try? JSONSerialization.jsonObject(with: data) as? JSONMap else { return nil }
        return (values.text("token"), values.text("email"))
    }

    static func save(token: String, email: String) {
        clear()
        guard let data = try? JSONSerialization.data(withJSONObject: ["token": token, "email": email]) else { return }
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account,
                                    kSecValueData as String: data]
        SecItemAdd(query as CFDictionary, nil)
    }

    static func clear() {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecAttrAccount as String: account]
        SecItemDelete(query as CFDictionary)
    }
}

@MainActor
final class AppModel: ObservableObject {
    @Published var session: CollectorSession?
    @Published var busy = false
    @Published var errorMessage: String?
    private let api = APIClient()
    let locationProvider = LocationProvider()

    func restoreSession() async {
        guard let (token, email) = TokenStore.read(), !token.isEmpty, !email.isEmpty else { return }
        busy = true
        defer { busy = false }
        do { session = try await profile(token: token, email: email) }
        catch { TokenStore.clear(); errorMessage = error.localizedDescription }
    }

    func signIn(email: String, password: String) async {
        busy = true
        errorMessage = nil
        defer { busy = false }
        do {
            let value = try await api.request(base: APIClient.security, path: "Auth/login", method: "POST",
                                              body: ["email": email, "password": password, "returnSecureToken": true])
            let envelope = value as? JSONMap ?? [:]
            if envelope["status"] as? Bool == false { throw APIError.server(envelope.text("message")) }
            let token = envelope.object("data").text("token").isEmpty ? envelope.text("token") : envelope.object("data").text("token")
            if token.isEmpty { throw APIError.server("El servidor no devolvió la sesión.") }
            let result = try await profile(token: token, email: email)
            TokenStore.save(token: token, email: email)
            session = result
        } catch { errorMessage = error.localizedDescription }
    }

    private func profile(token: String, email: String) async throws -> CollectorSession {
        let value = try await api.request(base: APIClient.security,
                                          path: "User/email/\(email)", token: token)
        let envelope = value as? JSONMap ?? [:]
        let data = envelope.object("data").isEmpty ? envelope : envelope.object("data")
        let userId = data.int("id", "idUser")
        let companyId = data.int("userRoot", "idRoot", "idCompany", "id_company")
        if userId <= 0 || companyId <= 0 { throw APIError.server("La cuenta no tiene empresa o cobrador asociado.") }
        let collectorName = data.text("displayName", "usersmall").isEmpty ? email.components(separatedBy: "@")[0] : data.text("displayName", "usersmall")
        var companyName = "BIAPP"
        var companyLogo: Data?
        if let root = try? await api.request(base: APIClient.smp, path: "Root/\(companyId)", token: token) as? JSONMap {
            let data = root.object("data").isEmpty ? root : root.object("data")
            companyName = data.text("name").isEmpty ? companyName : data.text("name")
            companyLogo = await loadCompanyLogo(data)
        }
        return CollectorSession(token: token, email: email, userId: userId, companyId: companyId,
                                collectorName: collectorName, companyName: companyName, companyLogo: companyLogo)
    }

    private func loadCompanyLogo(_ company: JSONMap) async -> Data? {
        for key in ["picture", "picture2"] {
            let source = company.text(key)
            if source.hasPrefix("data:image/"), let comma = source.firstIndex(of: ","),
               let data = Data(base64Encoded: String(source[source.index(after: comma)...])),
               CGImageSourceCreateWithData(data as CFData, nil) != nil {
                return data
            }
            guard let url = URL(string: source), url.scheme?.lowercased() == "https" else { continue }
            var request = URLRequest(url: url)
            request.timeoutInterval = 8
            if let (data, response) = try? await URLSession.shared.data(for: request),
               (response as? HTTPURLResponse)?.statusCode == 200, data.count <= 4_000_000,
               CGImageSourceCreateWithData(data as CFData, nil) != nil {
                return data
            }
        }
        return nil
    }

    func signOut() { TokenStore.clear(); session = nil; errorMessage = nil }

    private func authenticated() throws -> CollectorSession {
        guard let session else { throw APIError.missingSession }
        return session
    }

    func customers() async throws -> [Customer] {
        let session = try authenticated()
        let value = try await api.request(base: APIClient.administration, path: "Customer/company", token: session.token,
                                          query: [URLQueryItem(name: "idCompany", value: String(session.companyId)),
                                                  URLQueryItem(name: "Type", value: "CUSTOMERS")])
        return api.rows(value).map(Customer.init).filter { $0.id > 0 }
    }

    func loans(customerId: Int) async throws -> [Loan] {
        let session = try authenticated()
        let value = try await api.request(base: APIClient.administration, path: "PrestamosCobranza/cliente/\(customerId)", token: session.token)
        return api.rows(value).map(Loan.init)
    }

    func paymentTypes() async throws -> [PaymentType] {
        let session = try authenticated()
        let value = try await api.request(base: APIClient.administration, path: "Catalog/getCatalogs", token: session.token,
                                          query: [URLQueryItem(name: "idCompany", value: String(session.companyId)),
                                                  URLQueryItem(name: "type", value: "COBRO_PAGO")])
        return api.rows(value).map(PaymentType.init).filter { $0.id > 0 }
    }

    func recordPayment(customer: Customer, loan: Loan, installment: Installment, amount: Double,
                       paymentType: PaymentType, latitude: Double, longitude: Double) async throws -> Receipt {
        let session = try authenticated()
        let before = loan.remaining
        let body: JSONMap = ["monto": amount, "fechaPago": DateText.iso.string(from: Date()),
                             "idTipoPago": paymentType.id, "idUsuarioCobrador": session.userId,
                             "origenCobro": "DOMICILIO", "ubicacionLatitud": latitude, "ubicacionLongitud": longitude]
        let value = try await api.request(base: APIClient.administration,
                                          path: "PrestamosCobranza/cuota/\(installment.id)/abonos", token: session.token,
                                          method: "POST", body: body)
        let envelope = value as? JSONMap ?? [:]
        let data = envelope.object("data").isEmpty ? envelope : envelope.object("data")
        let paymentId = data.int("id", "paymentId")
        if paymentId <= 0 { throw APIError.server("El servidor guardó el abono, pero no devolvió el folio. Consulta Historial antes de registrarlo otra vez.") }
        return Receipt(id: paymentId, customer: customer.name, loanId: loan.id,
                       installmentNumber: installment.number, installmentCount: loan.installments.count,
                       capital: loan.capital, interest: loan.interest,
                       initialBalance: loan.installments.reduce(0) { $0 + $1.scheduled },
                       previousBalance: before, amount: amount, currentBalance: max(0, before - amount),
                       paymentType: paymentType.name, date: DateText.iso.string(from: Date()), collector: session.collectorName)
    }

    func history(from: Date, to: Date, search: String, page: Int) async throws -> HistoryPage {
        let session = try authenticated()
        let value = try await api.request(base: APIClient.administration,
                                          path: "PrestamosCobranza/historial/\(session.companyId)/\(session.userId)", token: session.token,
                                          query: [URLQueryItem(name: "from", value: DateText.iso.string(from: from)),
                                                  URLQueryItem(name: "to", value: DateText.iso.string(from: to)),
                                                  URLQueryItem(name: "q", value: search),
                                                  URLQueryItem(name: "page", value: String(page)),
                                                  URLQueryItem(name: "pageSize", value: "25")])
        let data = value as? JSONMap ?? [:]
        return HistoryPage(items: data.rows("items").map(HistoryItem.init), total: data.int("total"),
                           totalAmount: data.amount("totalAmount"))
    }

    func receipt(for item: HistoryItem, paymentTypes: [PaymentType]) async throws -> Receipt {
        let session = try authenticated()
        let loans = try await loans(customerId: item.customerId)
        guard let loan = loans.first(where: { $0.id == item.loanId }),
              let installment = loan.installments.first(where: { $0.id == item.installmentId }) else {
            throw APIError.server("No se encontró el préstamo de este abono.")
        }
        let all = loan.installments.flatMap(\.payments).filter { $0["active"] as? Bool != false }
            .sorted { $0.text("fechaPago", "inicio") + $0.text("inicio") < $1.text("fechaPago", "inicio") + $1.text("inicio") }
        guard let index = all.firstIndex(where: { $0.int("id") == item.id }) else {
            throw APIError.server("No se encontró el abono seleccionado.")
        }
        let initial = loan.installments.reduce(0) { $0 + $1.scheduled }
        let prior = all.prefix(index).reduce(0) { $0 + $1.amount("monto") }
        let typeName = paymentTypes.first(where: { $0.id == item.paymentTypeId })?.name ?? "Pago"
        return Receipt(id: item.id, customer: item.customer, loanId: loan.id,
                       installmentNumber: installment.number, installmentCount: loan.installments.count,
                       capital: loan.capital, interest: loan.interest,
                       initialBalance: initial, previousBalance: max(0, initial - prior),
                       amount: item.amount, currentBalance: max(0, initial - prior - item.amount),
                       paymentType: typeName, date: item.date, collector: session.collectorName)
    }

    func equipment() async throws -> JSONMap? {
        let session = try authenticated()
        let value = try await api.request(base: APIClient.telegram, path: "cobranza-printer/me/assignment", token: session.token)
        return (value as? JSONMap)?.object("assignment")
    }
}
