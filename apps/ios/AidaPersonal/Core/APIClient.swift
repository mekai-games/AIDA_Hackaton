import Foundation
import Security

// MARK: - Keychain (token di sessione: mai in UserDefaults)

enum Keychain {
    private static let service = "demo.aida.personal.session"

    static func save(_ data: Data, account: String) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        SecItemDelete(base as CFDictionary)
        var add = base
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    static func load(account: String) -> Data? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess else { return nil }
        return out as? Data
    }

    static func delete(account: String) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        SecItemDelete(q as CFDictionary)
    }
}

// MARK: - Errori

enum APIError: LocalizedError, Equatable {
    case server(status: Int, code: String, message: String)
    case unauthorized
    case network(String)
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case .server(_, _, let m): return m
        case .unauthorized: return "La sessione è scaduta. Accedi di nuovo."
        case .network: return "Non riesco a raggiungere Aida. Controlla la connessione e riprova."
        case .decoding: return "Risposta inattesa dal servizio."
        }
    }

    var code: String {
        switch self {
        case .server(_, let c, _): return c
        case .unauthorized: return "unauthorized"
        case .network: return "network"
        case .decoding: return "decoding"
        }
    }
}

private struct ErrorEnvelope: Decodable {
    struct E: Decodable { let code: String; let message: String }
    let error: E
}

// MARK: - Client

/// Client HTTP delle API Aida (/api/v1). Le app non contengono segreti: solo il token dell'utente, nel Portachiavi.
@MainActor
@Observable
final class APIClient {
    static let shared = APIClient()

    private(set) var tokens: Tokens?
    var onUnauthorized: (() -> Void)?

    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()
    private var refreshTask: Task<Tokens, Error>?

    private init() {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 45
        cfg.waitsForConnectivity = false
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = URLSession(configuration: cfg)
        if let d = Keychain.load(account: "tokens"), let t = try? JSONDecoder().decode(Tokens.self, from: d) { tokens = t }
    }

    var baseURL: URL {
        let raw = AppSettings.shared.apiBaseURL.trimmingCharacters(in: .whitespacesAndNewlines)
        return URL(string: raw.hasSuffix("/") ? String(raw.dropLast()) : raw) ?? URL(string: "http://localhost:3000")!
    }

    func store(_ t: Tokens?) {
        tokens = t
        if let t, let d = try? encoder.encode(t) { Keychain.save(d, account: "tokens") } else { Keychain.delete(account: "tokens") }
    }

    // MARK: Richieste

    func get<T: Decodable>(_ path: String, query: [String: String] = [:], subject: String? = nil) async throws -> T {
        try await request("GET", path, query: query, body: Optional<Empty>.none, subject: subject)
    }

    func post<T: Decodable, B: Encodable>(_ path: String, body: B, subject: String? = nil) async throws -> T {
        try await request("POST", path, body: body, subject: subject)
    }

    func post<T: Decodable>(_ path: String, subject: String? = nil) async throws -> T {
        try await request("POST", path, body: Empty(), subject: subject)
    }

    func patch<T: Decodable, B: Encodable>(_ path: String, body: B) async throws -> T {
        try await request("PATCH", path, body: body)
    }

    func delete<T: Decodable>(_ path: String, subject: String? = nil) async throws -> T {
        try await request("DELETE", path, body: Optional<Empty>.none, subject: subject)
    }

    func raw(_ path: String) async throws -> Data {
        let (data, _) = try await perform(makeRequest("GET", path, query: [:], body: nil, subject: nil), authorized: true, allowRefresh: true)
        return data
    }

    struct Empty: Codable {}

    private func request<T: Decodable, B: Encodable>(_ method: String, _ path: String, query: [String: String] = [:], body: B?, subject: String? = nil) async throws -> T {
        let bodyData = try body.map { try encoder.encode($0) }
        let req = makeRequest(method, path, query: query, body: bodyData, subject: subject)
        let (data, _) = try await perform(req, authorized: !path.hasPrefix("/auth/"), allowRefresh: !path.hasPrefix("/auth/"))
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            #if DEBUG
            print("[Aida] decodifica \(path): \(error)\n\(String(data: data, encoding: .utf8)?.prefix(600) ?? "")")
            #endif
            throw APIError.decoding(String(describing: error))
        }
    }

    private func makeRequest(_ method: String, _ path: String, query: [String: String], body: Data?, subject: String?) -> URLRequest {
        var comps = URLComponents(url: baseURL.appendingPathComponent("api/v1" + path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { comps.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) } }
        var r = URLRequest(url: comps.url!)
        r.httpMethod = method
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        r.setValue("AidaPersonal-iOS/0.1", forHTTPHeaderField: "User-Agent")
        if let body { r.httpBody = body; r.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if let subject { r.setValue(subject, forHTTPHeaderField: "X-Aida-Subject") }
        return r
    }

    private func perform(_ base: URLRequest, authorized: Bool, allowRefresh: Bool) async throws -> (Data, HTTPURLResponse) {
        var req = base
        if authorized, let t = tokens { req.setValue("Bearer \(t.accessToken)", forHTTPHeaderField: "Authorization") }
        let data: Data
        let resp: URLResponse
        do {
            (data, resp) = try await session.data(for: req)
        } catch {
            throw APIError.network(error.localizedDescription)
        }
        guard let http = resp as? HTTPURLResponse else { throw APIError.network("risposta non HTTP") }
        if http.statusCode == 401 && authorized {
            if allowRefresh, tokens != nil, (try? await refresh()) != nil {
                return try await perform(base, authorized: true, allowRefresh: false)
            }
            store(nil)
            onUnauthorized?()
            throw APIError.unauthorized
        }
        guard (200..<300).contains(http.statusCode) else {
            if let e = try? decoder.decode(ErrorEnvelope.self, from: data) {
                throw APIError.server(status: http.statusCode, code: e.error.code, message: e.error.message)
            }
            throw APIError.server(status: http.statusCode, code: "http_\(http.statusCode)", message: "Il servizio ha risposto con un errore (\(http.statusCode)).")
        }
        return (data, http)
    }

    /// Rinnovo del token con rotazione del refresh token (una sola richiesta alla volta).
    @discardableResult
    func refresh() async throws -> Tokens {
        if let refreshTask { return try await refreshTask.value }
        guard let rt = tokens?.refreshToken else { throw APIError.unauthorized }
        let task = Task<Tokens, Error> {
            struct Body: Encodable { let refreshToken: String }
            var r = makeRequest("POST", "/auth/refresh", query: [:], body: try encoder.encode(Body(refreshToken: rt)), subject: nil)
            r.timeoutInterval = 20
            let (data, resp) = try await session.data(for: r)
            guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw APIError.unauthorized }
            return try decoder.decode(Tokens.self, from: data)
        }
        refreshTask = task
        defer { refreshTask = nil }
        let t = try await task.value
        store(t)
        return t
    }
}
