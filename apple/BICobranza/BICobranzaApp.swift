import SwiftUI

@main
struct BICobranzaApp: App {
    @StateObject private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            Group {
                if model.session == nil { LoginView() }
                else { DashboardView() }
            }
            .environmentObject(model)
            .environment(\.locale, Locale(identifier: "es_MX"))
            .task { await model.restoreSession() }
        }
    }
}
