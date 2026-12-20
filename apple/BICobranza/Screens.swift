import SwiftUI
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

private let brand = Color(red: 0.09, green: 0.36, blue: 0.66)

struct LoginView: View {
    @EnvironmentObject private var model: AppModel
    @State private var email = ""
    @State private var password = ""

    var body: some View {
        VStack(spacing: 18) {
            Image("BrandIcon")
                .resizable().scaledToFit().frame(width: 90, height: 90)
                .clipShape(RoundedRectangle(cornerRadius: 18))
            Text("BIAPP COBRANZA").font(.title.bold())
            Text("Acceso para cobradores").foregroundColor(.secondary)
            TextField("Correo electrónico", text: $email)
                #if os(iOS)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                #endif
            SecureField("Contraseña", text: $password)
                #if os(iOS)
                .textContentType(.password)
                #endif
            if let error = model.errorMessage { ErrorBanner(message: error) }
            Button {
                Task { await model.signIn(email: email.trimmingCharacters(in: .whitespacesAndNewlines), password: password) }
            } label: {
                if model.busy { ProgressView().frame(maxWidth: .infinity) }
                else { Text("Iniciar sesión").frame(maxWidth: .infinity) }
            }
            .buttonStyle(.borderedProminent)
            .disabled(model.busy || email.isEmpty || password.isEmpty)
        }
        .padding(30)
        .frame(maxWidth: 420)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct DashboardView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        NavigationView {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 5) {
                        CompanyLogoView(data: model.session?.companyLogo)
                            .padding(.bottom, 8)
                        Text(model.session?.companyName ?? "BIAPP").font(.headline)
                        Text("Hola, \(model.session?.collectorName ?? "cobrador")")
                            .font(.title2.bold())
                        Text(model.session?.email ?? "").font(.caption).foregroundColor(.secondary)
                    }
                    .padding(.vertical, 10)
                }
                Section("Cobranza") {
                    NavigationLink { CustomerSearchView() } label: { MenuRow(icon: "plus.circle.fill", title: "Registrar abono", detail: "Buscar cliente y capturar un pago") }
                    NavigationLink { HistoryView() } label: { MenuRow(icon: "clock.arrow.circlepath", title: "Mi historial", detail: "Buscar y reimprimir comprobantes") }
                    NavigationLink { EquipmentView() } label: { MenuRow(icon: "printer.fill", title: "Mi equipo", detail: "Consultar el equipo registrado") }
                }
            }
            .navigationTitle("Cobranza")
            .toolbar { Button("Cerrar sesión") { model.signOut() } }
        }
    }
}

private struct CompanyLogoView: View {
    let data: Data?

    var body: some View {
        Group {
            #if os(iOS)
            if let data, let logo = UIImage(data: data) {
                Image(uiImage: logo).resizable().scaledToFit()
            } else {
                Image("BrandIcon").resizable().scaledToFit()
            }
            #elseif os(macOS)
            if let data, let logo = NSImage(data: data) {
                Image(nsImage: logo).resizable().scaledToFit()
            } else {
                Image("BrandIcon").resizable().scaledToFit()
            }
            #endif
        }
        .frame(width: 96, height: 64)
        .accessibilityLabel("Logo de la empresa")
    }
}

private struct MenuRow: View {
    let icon: String
    let title: String
    let detail: String
    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: icon).font(.title2).foregroundColor(brand).frame(width: 32)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.headline)
                Text(detail).font(.caption).foregroundColor(.secondary)
            }
        }.padding(.vertical, 5)
    }
}

struct CustomerSearchView: View {
    @EnvironmentObject private var model: AppModel
    @State private var customers: [Customer] = []
    @State private var search = ""
    @State private var loading = true
    @State private var error: String?

    private var filtered: [Customer] {
        let term = search.trimmingCharacters(in: .whitespacesAndNewlines)
        guard term.count >= 2 else { return [] }
        return customers.filter { customer in
            [customer.name, customer.phone, customer.code, String(customer.id)]
                .contains { $0.localizedCaseInsensitiveContains(term) }
        }.prefix(30).map { $0 }
    }

    var body: some View {
        List {
            if loading { ProgressView("Cargando clientes…") }
            else if let error { ErrorBanner(message: error) }
            else if search.count < 2 { Text("Escribe al menos dos caracteres para buscar.").foregroundColor(.secondary) }
            else if filtered.isEmpty { Text("No se encontraron clientes.").foregroundColor(.secondary) }
            else {
                ForEach(filtered) { customer in
                    NavigationLink { LoanListView(customer: customer) } label: {
                        VStack(alignment: .leading) {
                            Text(customer.name.isEmpty ? "Cliente #\(customer.id)" : customer.name)
                            Text("#\(customer.id)  \(customer.phone)").font(.caption).foregroundColor(.secondary)
                        }
                    }
                }
            }
        }
        .searchable(text: $search, prompt: "Nombre, teléfono o número")
        .navigationTitle("Buscar cliente")
        .task {
            do { customers = try await model.customers() }
            catch { self.error = error.localizedDescription }
            loading = false
        }
    }
}

struct LoanListView: View {
    @EnvironmentObject private var model: AppModel
    let customer: Customer
    @State private var loans: [Loan] = []
    @State private var loading = true
    @State private var error: String?

    var body: some View {
        List {
            if loading { ProgressView("Cargando préstamos…") }
            else if let error { ErrorBanner(message: error) }
            else if loans.filter({ $0.active && $0.remaining > 0 }).isEmpty { Text("Este cliente no tiene préstamos pendientes.").foregroundColor(.secondary) }
            else {
                ForEach(loans.filter { $0.active && $0.remaining > 0 }) { loan in
                    NavigationLink { InstallmentListView(customer: customer, loan: loan) } label: {
                        VStack(alignment: .leading) {
                            Text("Préstamo #\(loan.id)").font(.headline)
                            Text("Saldo: \(loan.remaining.money)").foregroundColor(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle(customer.name)
        .task {
            do { loans = try await model.loans(customerId: customer.id) }
            catch { self.error = error.localizedDescription }
            loading = false
        }
    }
}

struct InstallmentListView: View {
    let customer: Customer
    let loan: Loan
    private var upcoming: [Installment] {
        Array(loan.installments.filter { $0.remaining > 0 }
            .sorted { $0.dueDate < $1.dueDate }.prefix(3))
    }

    var body: some View {
        List {
            if upcoming.isEmpty { Text("Este préstamo no tiene cuotas pendientes.").foregroundColor(.secondary) }
            ForEach(upcoming) { installment in
                NavigationLink { PaymentFormView(customer: customer, loan: loan, installment: installment) } label: {
                    VStack(alignment: .leading) {
                        Text("Cuota \(installment.number)").font(.headline)
                        Text("\(DateText.show(installment.dueDate)) · Pendiente \(installment.remaining.money)")
                            .foregroundColor(.secondary)
                    }
                }
            }
        }
        .navigationTitle("Cuotas pendientes")
    }
}

struct PaymentFormView: View {
    @EnvironmentObject private var model: AppModel
    let customer: Customer
    let loan: Loan
    let installment: Installment
    @State private var types: [PaymentType] = []
    @State private var selectedTypeId = 0
    @State private var amountText = ""
    @State private var saving = false
    @State private var error: String?
    @State private var receipt: Receipt?

    var body: some View {
        Group {
            if let receipt { ReceiptScreen(receipt: receipt) }
            else {
                Form {
                    Section("Abono") {
                        InfoRow(label: "Cliente", value: customer.name)
                        InfoRow(label: "Préstamo", value: "#\(loan.id)")
                        InfoRow(label: "Cuota", value: "\(installment.number)")
                        InfoRow(label: "Saldo de la cuota", value: installment.remaining.money)
                    }
                    Section("Captura") {
                        Picker("Forma de pago", selection: $selectedTypeId) {
                            Text("Selecciona una forma").tag(0)
                            ForEach(types) { type in Text(type.name).tag(type.id) }
                        }
                        TextField("Monto recibido", text: $amountText)
                            #if os(iOS)
                            .keyboardType(.decimalPad)
                            #endif
                    }
                    if let error { ErrorBanner(message: error) }
                    Section {
                        Button {
                            Task { await submit() }
                        } label: {
                            if saving { ProgressView() }
                            else { Text("Confirmar y registrar abono") }
                        }
                        .disabled(saving || selectedTypeId == 0 || amountText.isEmpty)
                    } footer: {
                        Text("La ubicación del dispositivo se registra junto con el pago.")
                    }
                }
            }
        }
        .navigationTitle(receipt == nil ? "Registrar abono" : "Abono guardado")
        .task {
            do { types = try await model.paymentTypes() }
            catch { self.error = error.localizedDescription }
        }
    }

    @MainActor
    private func submit() async {
        guard let amount = Double(amountText.replacingOccurrences(of: ",", with: ".")), amount > 0,
              amount <= installment.remaining else {
            error = "El monto debe ser mayor a cero y no superar \(installment.remaining.money)."
            return
        }
        guard let paymentType = types.first(where: { $0.id == selectedTypeId }) else {
            error = "Selecciona una forma de pago."
            return
        }
        saving = true
        error = nil
        defer { saving = false }
        do {
            let location = try await model.locationProvider.current()
            receipt = try await model.recordPayment(customer: customer, loan: loan, installment: installment,
                                                    amount: amount, paymentType: paymentType,
                                                    latitude: location.latitude, longitude: location.longitude)
        } catch { self.error = error.localizedDescription }
    }
}

struct HistoryView: View {
    @EnvironmentObject private var model: AppModel
    @State private var from = Calendar.current.date(byAdding: .day, value: -30, to: Date()) ?? Date()
    @State private var to = Date()
    @State private var search = ""
    @State private var page = 1
    @State private var result = HistoryPage(items: [], total: 0, totalAmount: 0)
    @State private var types: [PaymentType] = []
    @State private var typesLoaded = false
    @State private var loading = false
    @State private var error: String?
    @State private var openingPdfId: Int?
    @State private var pdfPreview: HistoryPDFPreview?
    @State private var hasSearched = false
    @State private var firstVisibleIndex = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 10) {
                Text("Buscar abonos").font(.headline)
                DatePicker("Desde", selection: $from, displayedComponents: .date)
                DatePicker("Hasta", selection: $to, displayedComponents: .date)
                TextField("Folio o cliente", text: $search)
                    .textFieldStyle(.roundedBorder)
                Button("Buscar") { Task { await load(1) } }.disabled(loading)
                    .buttonStyle(.borderedProminent)
            }
            if let error { ErrorBanner(message: error) }
            if hasSearched && loading { ProgressView("Consultando historial…").frame(maxWidth: .infinity) }
            else if hasSearched {
                ScrollViewReader { proxy in
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("\(result.total) abonos · \(result.totalAmount.money)").font(.headline)
                            Spacer()
                            if result.total > 25 {
                                Button("Anterior") { Task { await load(page - 1) } }.disabled(page <= 1)
                                Text("\(page)/\(max(1, (result.total + 24) / 25))").foregroundColor(.secondary)
                                Button("Siguiente") { Task { await load(page + 1) } }.disabled(page * 25 >= result.total)
                            }
                        }
                        if result.items.count > 4 {
                            HStack {
                                Button("Subir") {
                                    firstVisibleIndex = max(0, firstVisibleIndex - 4)
                                    withAnimation { proxy.scrollTo(result.items[firstVisibleIndex].id, anchor: .top) }
                                }.disabled(firstVisibleIndex == 0)
                                Button("Bajar") {
                                    firstVisibleIndex = min(result.items.count - 1, firstVisibleIndex + 4)
                                    withAnimation { proxy.scrollTo(result.items[firstVisibleIndex].id, anchor: .top) }
                                }.disabled(firstVisibleIndex >= result.items.count - 1)
                                Text("Desliza o usa la barra para ver más").font(.caption).foregroundColor(.secondary)
                            }
                        }
                        ScrollView(.vertical, showsIndicators: true) {
                            LazyVStack(alignment: .leading, spacing: 10) {
                                #if os(macOS)
                                VisibleHistoryScrollBar().frame(height: 1).opacity(0)
                                #endif
                                if result.items.isEmpty {
                                    Text("No hay abonos en este período.").foregroundColor(.secondary)
                                }
                                ForEach(result.items) { item in
                                    VStack(alignment: .leading, spacing: 8) {
                                        Text("COB-\(String(format: "%08d", item.id)) · \(item.customer)")
                                        Text("\(DateText.show(item.date)) · \(item.amount.money)")
                                            .font(.caption).foregroundColor(.secondary)
                                        HStack {
                                            Button {
                                                Task { await openPDF(item) }
                                            } label: {
                                                if openingPdfId == item.id { ProgressView() }
                                                else { Label("Ver PDF", systemImage: "doc.richtext") }
                                            }
                                            .disabled(openingPdfId != nil)
                                            NavigationLink { HistoryReceiptView(item: item, types: types) } label: {
                                                Label("Imprimir", systemImage: "printer")
                                            }
                                        }
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(12)
                                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
                                    .id(item.id)
                                }
                            }
                            .padding(.trailing, 14)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .navigationTitle("Mi historial")
        .sheet(item: $pdfPreview) { preview in
            NavigationView {
                ReceiptPreview(url: preview.url)
                    .toolbar { Button("Cerrar") { pdfPreview = nil } }
            }
        }
    }

    @MainActor
    private func load(_ pageNumber: Int) async {
        hasSearched = true
        guard from <= to else { error = "La fecha inicial no puede ser posterior a la final."; return }
        loading = true
        error = nil
        if pageNumber == 1 { result = HistoryPage(items: [], total: 0, totalAmount: 0); page = 1 }
        defer { loading = false }
        do {
            if !typesLoaded {
                types = (try? await model.paymentTypes()) ?? []
                typesLoaded = true
            }
            result = try await model.history(from: from, to: to, search: search.trimmingCharacters(in: .whitespacesAndNewlines), page: pageNumber)
            page = pageNumber
            firstVisibleIndex = 0
        } catch { self.error = error.localizedDescription }
    }

    @MainActor
    private func openPDF(_ item: HistoryItem) async {
        openingPdfId = item.id
        error = nil
        defer { openingPdfId = nil }
        do {
            let receipt = try await model.receipt(for: item, paymentTypes: types)
            let url = try ReceiptPDF.make(receipt, company: model.session?.companyName ?? "BIAPP",
                                          logoData: model.session?.companyLogo)
            pdfPreview = HistoryPDFPreview(id: item.id, url: url)
        } catch { self.error = error.localizedDescription }
    }
}

#if os(macOS)
private struct VisibleHistoryScrollBar: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { NSView() }

    func updateNSView(_ view: NSView, context: Context) {
        DispatchQueue.main.async {
            var parent = view.superview
            while let current = parent {
                if let scroll = current as? NSScrollView {
                    scroll.hasVerticalScroller = true
                    scroll.autohidesScrollers = false
                    scroll.scrollerStyle = .legacy
                    return
                }
                parent = current.superview
            }
        }
    }
}
#endif

private struct HistoryPDFPreview: Identifiable {
    let id: Int
    let url: URL
}

struct HistoryReceiptView: View {
    @EnvironmentObject private var model: AppModel
    let item: HistoryItem
    let types: [PaymentType]
    @State private var receipt: Receipt?
    @State private var error: String?

    var body: some View {
        Group {
            if let receipt { ReceiptScreen(receipt: receipt) }
            else if let error { ErrorBanner(message: error).padding() }
            else { ProgressView("Preparando comprobante…") }
        }
        .navigationTitle("COB-\(item.id)")
        .task {
            do { receipt = try await model.receipt(for: item, paymentTypes: types) }
            catch { self.error = error.localizedDescription }
        }
    }
}

struct ReceiptScreen: View {
    @EnvironmentObject private var model: AppModel
    let receipt: Receipt
    @State private var pdfURL: URL?
    @State private var error: String?

    var body: some View {
        List {
            Section("Abono registrado") {
                InfoRow(label: "Folio", value: "COB-\(String(format: "%08d", receipt.id))")
                InfoRow(label: "Cliente", value: receipt.customer)
                InfoRow(label: "Fecha", value: DateText.show(receipt.date))
                InfoRow(label: "Monto", value: receipt.amount.money)
                InfoRow(label: "Saldo actual", value: receipt.currentBalance.money)
            }
            Section("Comprobante") {
                if let pdfURL {
                    NavigationLink { ReceiptPreview(url: pdfURL) } label: { Label("Ver PDF", systemImage: "doc.richtext") }
                    Button { do { try ReceiptPrinter.printFile(pdfURL) } catch { self.error = error.localizedDescription } } label: {
                        Label("Imprimir ticket", systemImage: "printer")
                    }
                    #if os(iOS)
                    ShareLink(item: pdfURL) { Label("Compartir PDF", systemImage: "square.and.arrow.up") }
                    #elseif os(macOS)
                    Button { do { try ReceiptExporter.save(pdfURL) } catch { self.error = error.localizedDescription } } label: {
                        Label("Guardar PDF…", systemImage: "square.and.arrow.down")
                    }
                    #endif
                } else { ProgressView("Generando PDF…") }
            }
            if let error { ErrorBanner(message: error) }
        }
        .task {
            do {
                pdfURL = try ReceiptPDF.make(receipt, company: model.session?.companyName ?? "BIAPP",
                                             logoData: model.session?.companyLogo)
            }
            catch { self.error = error.localizedDescription }
        }
    }
}

struct EquipmentView: View {
    @EnvironmentObject private var model: AppModel
    @State private var assignment: JSONMap?
    @State private var loaded = false
    @State private var error: String?

    var body: some View {
        List {
            Section("Equipo registrado") {
                if !loaded { ProgressView("Consultando equipo…") }
                else if let error { ErrorBanner(message: error) }
                else if let assignment {
                    let name = "\(assignment.text("manufacturer")) \(assignment.text("model"))"
                    Text(name.trimmingCharacters(in: .whitespaces).isEmpty ? "Modelo #\(assignment.int("modelId"))" : name)
                    Text("Asignado a tu usuario en Cobradores.").foregroundColor(.secondary)
                } else { Text("No hay equipo asignado a este cobrador.").foregroundColor(.secondary) }
            }
            Section("Imprimir desde Apple") {
                #if os(iOS)
                Text("Al imprimir un comprobante, iPhone o iPad mostrará las impresoras compatibles con AirPrint.")
                #elseif os(macOS)
                Text("Al imprimir un comprobante, Mac mostrará las impresoras instaladas en el sistema.")
                #endif
            }
        }
        .navigationTitle("Mi equipo")
        .task {
            do { assignment = try await model.equipment() }
            catch { self.error = error.localizedDescription }
            loaded = true
        }
    }
}

private struct ErrorBanner: View {
    let message: String
    var body: some View {
        Label(message, systemImage: "exclamationmark.triangle.fill")
            .foregroundColor(.orange)
            .padding(.vertical, 6)
    }
}

private struct InfoRow: View {
    let label: String
    let value: String
    var body: some View {
        HStack {
            Text(label)
            Spacer()
            Text(value).foregroundColor(.secondary).multilineTextAlignment(.trailing)
        }
    }
}
