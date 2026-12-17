// Isolated standalone QA target only. Synthetic records; no Firebase or account access.
import Foundation
import CryptoKit
import Security
import Capacitor
import UIKit
import WebKit

private enum GuestStorageError: Error {
    case invalid, unavailable, conflict, missingKey, missingFile, oversized, corrupt, full
    case keychainRead(OSStatus), keychainAdd(OSStatus)
}

private let guestIO = DispatchQueue(label: "com.dajeongrok.spike.guest-storage")
private let maxRecordBytes = 100_000
private let maxJournalBytes = 12_000_000
private let maxEntries = 100

private func encoded(_ object: [String: Any]) throws -> Data {
    guard JSONSerialization.isValidJSONObject(object) else { throw GuestStorageError.invalid }
    return try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
}

private func getObject(_ data: Data) throws -> [String: Any] {
    guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
        throw GuestStorageError.corrupt
    }
    return object
}

private func token(_ data: Data) -> String {
    SHA256.hash(data: data).map { String(format: "%02x", Int($0)) }.joined()
}

private func uuid(_ value: String) -> Bool {
    value.range(of: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", options: .regularExpression) != nil
}

private struct QAPaths {
    let directory: URL
    let service: String

    static func native() throws -> QAPaths {
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                               appropriateFor: nil, create: true)
        return try QAPaths.make(directory: root.appendingPathComponent("DajeongrokGuestQA-v1", isDirectory: true),
                                service: "com.dajeongrok.spike.ios.guest.v1")
    }

    static func make(directory: URL, service: String) throws -> QAPaths {
        var dir = directory
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true,
                                                attributes: [.protectionKey: FileProtectionType.complete])
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try dir.setResourceValues(flags)
        guard try dir.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true else {
            throw GuestStorageError.unavailable
        }
        return QAPaths(directory: dir, service: service)
    }
}

private struct Snapshot {
    let token: String?
    let value: [String: Any]?
}

private struct SealedStore {
    let paths: QAPaths
    let name: String
    let maxBytes: Int

    var file: URL { paths.directory.appendingPathComponent(name + ".enc") }
    private var aad: Data { Data(("dajeongrok:ios:qa:v1:" + paths.service + ":" + name).utf8) }
    private var header: Data { Data("DJIOS1".utf8) }
    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: paths.service,
         kSecAttrAccount as String: name,
         kSecAttrSynchronizable as String: false]
    }

    private func existingKey() throws -> SymmetricKey? {
        var request = query
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess else { throw GuestStorageError.keychainRead(status) }
        guard let data = result as? Data, data.count == 32 else {
            throw GuestStorageError.unavailable
        }
        return SymmetricKey(data: data)
    }

    private func createKey() throws -> SymmetricKey {
        let key = SymmetricKey(size: .bits256)
        let bytes = key.withUnsafeBytes { Data($0) }
        var request = query
        request[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        request[kSecValueData as String] = bytes
        // Never update or delete an existing key. A collision is a failure, not recovery.
        let status = SecItemAdd(request as CFDictionary, nil)
        guard status == errSecSuccess else { throw GuestStorageError.keychainAdd(status) }
        return key
    }

    private func raw() throws -> Data? {
        do {
            let meta = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
            guard meta.isRegularFile == true, let size = meta.fileSize, size <= maxBytes + 128 else {
                throw GuestStorageError.oversized
            }
        } catch let error as NSError {
            // Only positive ENOENT is absence; permission/locked-device/I/O errors are not empty.
            if error.domain == NSCocoaErrorDomain &&
                (error.code == NSFileNoSuchFileError || error.code == NSFileReadNoSuchFileError) { return nil }
            throw error
        }
        let data = try Data(contentsOf: file)
        guard data.count <= maxBytes + 128 else { throw GuestStorageError.oversized }
        return data
    }

    func read() throws -> Snapshot {
        let key = try existingKey()
        guard let data = try raw() else {
            // Deliberately fail closed even after a possible interrupted first write or reinstall.
            guard key == nil else { throw GuestStorageError.missingFile }
            return Snapshot(token: nil, value: nil)
        }
        guard let key = key else { throw GuestStorageError.missingKey }
        guard data.starts(with: header), data.count >= header.count + 28 else { throw GuestStorageError.corrupt }
        let box = try AES.GCM.SealedBox(combined: Data(data.dropFirst(header.count)))
        let clear = try AES.GCM.open(box, using: key, authenticating: aad)
        guard clear.count <= maxBytes else { throw GuestStorageError.oversized }
        return Snapshot(token: token(data), value: try getObject(clear))
    }

    func compareAndSwap(expected: String?, value: [String: Any]) throws -> Bool {
        let prior = try read() // authentication/permission/corruption errors stop before any write
        guard prior.token == expected else { return false }
        let clear = try encoded(value)
        guard clear.count <= maxBytes else { throw GuestStorageError.oversized }
        let key: SymmetricKey
        if let current = try existingKey() { key = current }
        else {
            guard prior.token == nil else { throw GuestStorageError.missingKey }
            key = try createKey()
        }
        let box = try AES.GCM.seal(clear, using: key, authenticating: aad)
        guard let combined = box.combined else { throw GuestStorageError.unavailable }
        var data = header
        data.append(combined)
        // Atomic replace, never plaintext. An acknowledged operation additionally verifies read-back.
        // Not a claim of flush-to-hardware or power-loss durability.
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        let verified = try read()
        guard verified.token == token(data), let object = verified.value, try encoded(object) == clear else {
            throw GuestStorageError.corrupt
        }
        return true
    }
}

private struct JournalRecord: Codable, Equatable {
    let id: String
    let entryDate: String
    let title: String
    let body: String
    let createdAt: String
    let referencePrompt: String?

    func validate() throws {
        guard uuid(id), entryDate.range(of: "^20[0-9]{2}-[0-9]{2}-[0-9]{2}$", options: .regularExpression) != nil,
              title.utf16.count <= 200, body.utf16.count <= 12_000,
              !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              (referencePrompt?.utf16.count ?? 0) <= 500 else { throw GuestStorageError.invalid }
        let day = DateFormatter()
        day.locale = Locale(identifier: "en_US_POSIX")
        day.calendar = Calendar(identifier: .gregorian)
        day.timeZone = TimeZone(secondsFromGMT: 0)
        day.dateFormat = "yyyy-MM-dd"
        day.isLenient = false
        guard let parsedDay = day.date(from: entryDate), day.string(from: parsedDay) == entryDate else {
            throw GuestStorageError.invalid
        }
        let instant = ISO8601DateFormatter()
        instant.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        instant.timeZone = TimeZone(secondsFromGMT: 0)
        guard createdAt.range(of: "^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$", options: .regularExpression) != nil,
              instant.date(from: createdAt) != nil,
              try JSONEncoder().encode(self).count <= maxRecordBytes else {
            throw GuestStorageError.invalid
        }
    }

    static func from(_ object: [String: Any]) throws -> JournalRecord {
        let value = try JSONDecoder().decode(JournalRecord.self, from: encoded(object))
        try value.validate()
        return value
    }

    func object() throws -> [String: Any] { try getObject(JSONEncoder().encode(self)) }
}

private struct JournalSnapshot: Codable {
    let version: Int
    let guest: String
    var records: [JournalRecord]

    func validate(guest expected: String) throws {
        guard version == 1, uuid(guest), guest == expected, records.count <= maxEntries,
              Set(records.map { $0.id }).count == records.count else { throw GuestStorageError.invalid }
        for record in records { try record.validate() }
    }
}

private struct GuestJournal {
    let store: SealedStore

    private func load(guest: String) throws -> (Snapshot, JournalSnapshot?) {
        guard uuid(guest) else { throw GuestStorageError.invalid }
        let snapshot = try store.read()
        guard let object = snapshot.value else { return (snapshot, nil) }
        let decoded = try JSONDecoder().decode(JournalSnapshot.self, from: encoded(object))
        try decoded.validate(guest: guest)
        return (snapshot, decoded)
    }

    func list(guest: String) throws -> [JournalRecord] {
        guard let snapshot = try load(guest: guest).1 else { throw GuestStorageError.missingFile }
        return snapshot.records
    }

    func append(guest: String, record: JournalRecord) throws -> (inserted: Bool, records: [JournalRecord]) {
        try record.validate()
        let (prior, saved) = try load(guest: guest)
        var journal = saved ?? JournalSnapshot(version: 1, guest: guest, records: [])
        if let old = journal.records.first(where: { $0.id == record.id }) {
            guard try encoded(old.object()) == encoded(record.object()) else { throw GuestStorageError.conflict }
            return (false, journal.records)
        }
        guard journal.records.count < maxEntries else { throw GuestStorageError.full }
        journal.records.append(record)
        let object = try getObject(JSONEncoder().encode(journal))
        guard try store.compareAndSwap(expected: prior.token, value: object) else { throw GuestStorageError.conflict }
        let confirmed = try list(guest: guest)
        guard confirmed == journal.records else { throw GuestStorageError.corrupt }
        return (true, confirmed)
    }
}

private func firstStore(_ paths: QAPaths) -> SealedStore { SealedStore(paths: paths, name: "guest-first-v1", maxBytes: maxRecordBytes) }
private func draftStore(_ paths: QAPaths) -> SealedStore { SealedStore(paths: paths, name: "guest-draft-v1", maxBytes: maxRecordBytes) }
private func journalStore(_ paths: QAPaths) -> GuestJournal {
    GuestJournal(store: SealedStore(paths: paths, name: "guest-journal-v1", maxBytes: maxJournalBytes))
}

// Bridge responses use the same shape as the existing Android plugins.
@objc(QAGuestVaultPlugin)
public final class QAGuestVaultPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QAGuestVaultPlugin"
    public let jsName = "GuestVault"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "compareAndSwap", returnType: CAPPluginReturnPromise)
    ]

    @objc func read(_ call: CAPPluginCall) {
        guestIO.async {
            do {
                let snapshot = try firstStore(QAPaths.native()).read()
                call.resolve(["token": snapshot.token.map { $0 as Any } ?? NSNull(), "value": snapshot.value.map { $0 as Any } ?? NSNull()])
            } catch { call.reject("guest_vault_unreadable") }
        }
    }

    @objc func compareAndSwap(_ call: CAPPluginCall) {
        guard let raw = call.options["expected"],
              raw is NSNull || raw is String,
              let value = call.options["value"] as? [String: Any] else {
            call.reject("guest_vault_invalid"); return
        }
        let expected = raw as? String
        guestIO.async {
            do {
                let committed = try firstStore(QAPaths.native()).compareAndSwap(expected: expected, value: value)
                call.resolve(["committed": committed])
            } catch { call.reject("guest_vault_write_failed") }
        }
    }
}

@objc(QAGuestDraftPlugin)
public final class QAGuestDraftPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QAGuestDraftPlugin"
    public let jsName = "GuestDraft"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "compareAndSwap", returnType: CAPPluginReturnPromise)
    ]

    @objc func read(_ call: CAPPluginCall) {
        guestIO.async {
            do {
                let snapshot = try draftStore(QAPaths.native()).read()
                call.resolve(["token": snapshot.token.map { $0 as Any } ?? NSNull(), "value": snapshot.value.map { $0 as Any } ?? NSNull()])
            } catch { call.reject("guest_draft_unreadable") }
        }
    }

    @objc func compareAndSwap(_ call: CAPPluginCall) {
        guard let raw = call.options["expected"],
              raw is NSNull || raw is String,
              let value = call.options["value"] as? [String: Any] else {
            call.reject("guest_draft_invalid"); return
        }
        let expected = raw as? String
        guestIO.async {
            do {
                let committed = try draftStore(QAPaths.native()).compareAndSwap(expected: expected, value: value)
                call.resolve(["committed": committed])
            } catch { call.reject("guest_draft_write_failed") }
        }
    }
}

@objc(QAGuestJournalPlugin)
public final class QAGuestJournalPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QAGuestJournalPlugin"
    public let jsName = "GuestJournal"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "append", returnType: CAPPluginReturnPromise)
    ]

    @objc func list(_ call: CAPPluginCall) {
        guard let guest = call.getString("guest") else { call.reject("guest_journal_invalid"); return }
        guestIO.async {
            do {
                let records = try journalStore(QAPaths.native()).list(guest: guest)
                call.resolve(["records": try records.map { try $0.object() }])
            } catch { call.reject("guest_journal_unreadable") }
        }
    }

    @objc func append(_ call: CAPPluginCall) {
        guard let guest = call.getString("guest"), let object = call.options["record"] as? [String: Any] else {
            call.reject("guest_journal_invalid"); return
        }
        guestIO.async {
            do {
                let record = try JournalRecord.from(object)
                let result = try journalStore(QAPaths.native()).append(guest: guest, record: record)
                call.resolve(["inserted": result.inserted, "records": try result.records.map { try $0.object() }])
            } catch { call.reject("guest_journal_write_failed") }
        }
    }
}

@objc(QAGuestBridgeViewController)
public final class QAGuestBridgeViewController: CAPBridgeViewController {
    override public func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(QAGuestVaultPlugin())
        bridge?.registerPluginInstance(QAGuestJournalPlugin())
        bridge?.registerPluginInstance(QAGuestDraftPlugin())
        #if DEBUG && targetEnvironment(simulator)
        NativeStoreSelfTest.runIfRequested()
        ProductDraftSelfTest.runIfRequested(webView)
        #endif
    }
}

#if DEBUG && targetEnvironment(simulator)
// Self-test is not a bridge method. Only the debug simulator launch arguments enable it.
// It uses a fresh run-specific directory and Keychain service, never the QA app's real vault.
private enum NativeStoreSelfTest {
    static func runIfRequested() {
        let args = ProcessInfo.processInfo.arguments
        guard let runArg = args.first(where: { $0.hasPrefix("--dj-store-run=") }),
              let phaseArg = args.first(where: { $0.hasPrefix("--dj-store-phase=") }) else { return }
        let run = String(runArg.dropFirst("--dj-store-run=".count))
        let phase = String(phaseArg.dropFirst("--dj-store-phase=".count))
        guard uuid(run), ["write", "read", "corrupt-draft", "corrupt-journal", "corrupt-first"].contains(phase),
              Bundle.main.bundleIdentifier == "com.dajeongrok.spike" else { return }
        guestIO.async {
            do {
                let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                       appropriateFor: nil, create: true)
                let paths = try QAPaths.make(directory: root.appendingPathComponent("DajeongrokNativeSelfTest-" + run, isDirectory: true),
                                             service: "com.dajeongrok.spike.ios.selftest." + run)
                let result = paths.directory.appendingPathComponent("result.txt")
                var stage = "start"
                do {
                    try execute(phase: phase, paths: paths, stage: &stage)
                    try Data(("PASS:" + phase).utf8).write(to: result, options: [.atomic])
                } catch {
                    // Only a fixed error category / numeric status; no payload, path or key.
                    let code: String
                    switch error {
                    case GuestStorageError.keychainRead(let status): code = "keychain-read-\(status)"
                    case GuestStorageError.keychainAdd(let status): code = "keychain-add-\(status)"
                    case let storage as GuestStorageError: code = String(describing: storage)
                    default:
                        let ns = error as NSError
                        code = "native-error-\(ns.code)"
                    }
                    try Data(("FAIL:" + phase + ":" + stage + ":" + code).utf8).write(to: result, options: [.atomic])
                }
            } catch { NSLog("QA self-test could not write result marker") }
        }
    }

    private static let guest = "10000000-0000-4000-8000-000000000001"
    private static let other = "10000000-0000-4000-8000-000000000002"
    private static let records = [
        JournalRecord(id: "20000000-0000-4000-8000-000000000001", entryDate: "2026-12-16", title: "QA title 1",
                      body: "QA iOS first synthetic 5811", createdAt: "2026-12-16T12:00:00.000Z", referencePrompt: nil),
        JournalRecord(id: "20000000-0000-4000-8000-000000000002", entryDate: "2026-12-16", title: "",
                      body: "QA iOS same day synthetic 5812", createdAt: "2026-12-16T13:00:00.000Z", referencePrompt: "QA question"),
        JournalRecord(id: "20000000-0000-4000-8000-000000000003", entryDate: "2026-12-15", title: "",
                      body: "QA iOS prior day synthetic 5813", createdAt: "2026-12-16T14:00:00.000Z", referencePrompt: nil)
    ]

    private static func check(_ condition: Bool) throws {
        if !condition { throw GuestStorageError.corrupt }
    }
    private static func mustFail(_ action: () throws -> Void) throws {
        do { try action() } catch { return }
        throw GuestStorageError.corrupt
    }
    private static func firstState() throws -> [String: Any] {
        ["version": 1, "revision": 2, "installationId": "30000000-0000-4000-8000-000000000001",
         "localGuestId": guest, "firstRecord": try records[0].object(), "artworkSeen": false,
         "linkStatus": "pending", "accountUid": NSNull(), "backedUpRecordId": NSNull()]
    }

    private static func execute(phase: String, paths: QAPaths, stage: inout String) throws {
        let first = firstStore(paths)
        let journal = journalStore(paths)
        let draft = draftStore(paths)
        let draftObject: [String: Any] = ["version": 1, "guest": guest, "revision": 1, "draft": ["phase": "editing", "updatedAt": 1797436800000 as Int64, "record": try records[2].object()]]
        let expected = try encoded(firstState())
        let garbage = Data("corrupt".utf8)

        switch phase {
        case "write":
            stage = "initial-first-read"
            try check(first.read().value == nil)
            stage = "first-cas"
            try check(first.compareAndSwap(expected: nil, value: firstState()))
            stage = "first-readback"
            guard let original = try first.read().value else { throw GuestStorageError.corrupt }
            try check(encoded(original) == expected)
            let firstBytes = try Data(contentsOf: first.file)
            try check(!first.compareAndSwap(expected: "wrong-token", value: firstState()))
            stage = "journal-append"
            for record in records { try check(journal.append(guest: guest, record: record).inserted) }
            stage = "journal-idempotency"
            try check(!journal.append(guest: guest, record: records[0]).inserted)
            stage = "journal-conflicts"
            let changed = JournalRecord(id: records[1].id, entryDate: records[1].entryDate, title: "", body: "different",
                                        createdAt: records[1].createdAt, referencePrompt: nil)
            try mustFail { _ = try journal.append(guest: guest, record: changed) }
            try mustFail { _ = try journal.list(guest: other) }
            try check(journal.list(guest: guest) == records)
            let journalBytes = try Data(contentsOf: journal.store.file)
            stage = "draft-initial-read"
            try check(draft.read().value == nil)
            stage = "draft-cas"
            try check(draft.compareAndSwap(expected: nil, value: draftObject))
            try check(!draft.compareAndSwap(expected: "wrong-token", value: draftObject))
            try check(Data(contentsOf: journal.store.file) == journalBytes)
            try check(Data(contentsOf: first.file) == firstBytes)
            // Only run-specific test objects are manipulated. Missing key/file is not a fresh store.
            stage = "missing-key"
            let absentKey = SealedStore(paths: paths, name: "selftest-missing-key", maxBytes: maxRecordBytes)
            try firstBytes.write(to: absentKey.file, options: [.atomic, .completeFileProtection])
            try mustFail { _ = try absentKey.read() }
            try mustFail { _ = try absentKey.compareAndSwap(expected: nil, value: firstState()) }
            try check(Data(contentsOf: absentKey.file) == firstBytes)
            stage = "missing-file"
            let absentFile = SealedStore(paths: paths, name: "selftest-missing-file", maxBytes: maxRecordBytes)
            try check(absentFile.compareAndSwap(expected: nil, value: firstState()))
            try FileManager.default.removeItem(at: absentFile.file)
            try mustFail { _ = try absentFile.read() }
            try mustFail { _ = try absentFile.compareAndSwap(expected: nil, value: firstState()) }
            try check(!FileManager.default.fileExists(atPath: absentFile.file.path))
        case "read":
            stage = "reopen"
            guard let original = try first.read().value else { throw GuestStorageError.corrupt }
            try check(encoded(original) == expected)
            try check(journal.list(guest: guest) == records)
            let firstBytes = try Data(contentsOf: first.file)
            let journalBytes = try Data(contentsOf: journal.store.file)
            let draftBytes = try Data(contentsOf: draft.file)
            guard let recoveredDraft = try draft.read().value else { throw GuestStorageError.corrupt }
            try check(encoded(recoveredDraft) == encoded(draftObject))
            for record in records {
                let text = Data(record.body.utf8)
                try check(firstBytes.range(of: text) == nil && journalBytes.range(of: text) == nil && draftBytes.range(of: text) == nil)
            }
        case "corrupt-draft":
            stage = "draft-corruption"
            let firstBytes = try Data(contentsOf: first.file)
            let journalBytes = try Data(contentsOf: journal.store.file)
            try garbage.write(to: draft.file, options: [.atomic, .completeFileProtection])
            try mustFail { _ = try draft.read() }
            try mustFail { _ = try draft.compareAndSwap(expected: nil, value: draftObject) }
            try check(Data(contentsOf: draft.file) == garbage)
            try check(Data(contentsOf: first.file) == firstBytes)
            try check(Data(contentsOf: journal.store.file) == journalBytes)
        case "corrupt-journal":
            stage = "journal-corruption"
            let firstBytes = try Data(contentsOf: first.file)
            try garbage.write(to: journal.store.file, options: [.atomic, .completeFileProtection])
            try mustFail { _ = try journal.list(guest: guest) }
            try mustFail { _ = try journal.append(guest: guest, record: records[2]) }
            try check(Data(contentsOf: journal.store.file) == garbage)
            try check(Data(contentsOf: first.file) == firstBytes)
        case "corrupt-first":
            stage = "first-corruption"
            try garbage.write(to: first.file, options: [.atomic, .completeFileProtection])
            try mustFail { _ = try first.read() }
            try mustFail { _ = try first.compareAndSwap(expected: nil, value: firstState()) }
            try check(Data(contentsOf: first.file) == garbage)
        default: throw GuestStorageError.invalid
        }
    }
}

// Uses the actual shared writer in a fresh disposable simulator. The local app origin,
// fixed phases and synthetic payloads are the only allowed inputs. No bridge testing
// API or script injection capability exists in a device/release build.
@MainActor
private enum ProductDraftSelfTest {
    private static let firstBody = "QA iOS product seed 6811"
    private static let draftBody = "QA iOS product recovered draft 6812"
    private static let draftTitle = "QA iOS draft title 6812"
    private static let phases = ["seed", "draft-write", "draft-commit", "verify", "corrupt-draft"]

    static func runIfRequested(_ view: WKWebView?) {
        let args = ProcessInfo.processInfo.arguments
        guard let runArg = args.first(where: { $0.hasPrefix("--dj-ui-run=") }),
              let phaseArg = args.first(where: { $0.hasPrefix("--dj-ui-phase=") }) else { return }
        let run = String(runArg.dropFirst("--dj-ui-run=".count))
        let phase = String(phaseArg.dropFirst("--dj-ui-phase=".count))
        guard uuid(run), phases.contains(phase),
              Bundle.main.bundleIdentifier == "com.dajeongrok.spike" else { return }
        Task { @MainActor in
            do {
                let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                       appropriateFor: nil, create: true)
                let directory = root.appendingPathComponent("DajeongrokProductSelfTest-" + run, isDirectory: true)
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let result = directory.appendingPathComponent("result.txt")
                let outcome: String
                do {
                    guard let view else { throw ProductTestError.stage("missing-webview") }
                    outcome = try await execute(phase: phase, webView: view)
                } catch ProductTestError.stage(let stage) {
                    outcome = "FAIL:" + phase + ":" + stage
                } catch {
                    // No exception descriptions, paths, keys or record payloads in markers.
                    outcome = "FAIL:" + phase + ":native-code-" + String((error as NSError).code)
                }
                try Data(outcome.utf8).write(to: result, options: [.atomic])
            } catch { NSLog("QA product self-test could not write result marker") }
        }
    }

    private enum ProductTestError: Error { case stage(String) }

    private static func pause() async throws {
        try await Task.sleep(nanoseconds: 200_000_000)
    }

    private static func execute(phase: String, webView: WKWebView) async throws -> String {
        // capacitorDidLoad occurs before the initial navigation. Wait for its actual local URL.
        let navigationDeadline = Date().addingTimeInterval(45)
        while Date() < navigationDeadline {
            if let url = webView.url, url.scheme == "capacitor", url.host == "localhost", !webView.isLoading {
                break
            }
            try await pause()
        }
        guard let url = webView.url, url.scheme == "capacitor", url.host == "localhost",
              !webView.isLoading,
              let destination = URL(string: "/product-qa.html", relativeTo: url)?.absoluteURL,
              destination.scheme == "capacitor", destination.host == "localhost" else {
            throw ProductTestError.stage("initial-local-page")
        }
        // Read the exact acknowledged draft before the UI commits it, then verify by immutable ID.
        var recovered: JournalRecord?
        if phase == "draft-commit" {
            recovered = try guestIO.sync {
                guard let snapshot = try draftStore(QAPaths.native()).read().value,
                      let draft = snapshot["draft"] as? [String: Any],
                      draft["phase"] as? String == "editing",
                      let object = draft["record"] as? [String: Any] else {
                    throw ProductTestError.stage("missing-editing-draft")
                }
                return try JournalRecord.from(object)
            }
            guard let recovered, recovered.body == draftBody, recovered.title == draftTitle,
                  recovered.entryDate == "2026-12-15", let question = recovered.referencePrompt,
                  !question.isEmpty else { throw ProductTestError.stage("wrong-draft-payload") }
        }
        webView.load(URLRequest(url: destination))
        let pageDeadline = Date().addingTimeInterval(45)
        while Date() < pageDeadline {
            if webView.url?.path == "/product-qa.html", !webView.isLoading { break }
            try await pause()
        }
        guard webView.url?.path == "/product-qa.html", webView.url?.scheme == "capacitor",
              webView.url?.host == "localhost", !webView.isLoading else {
            throw ProductTestError.stage("product-page")
        }
        let answer = try await webView.callAsyncJavaScript(script, arguments: [
            "phase": phase, "firstBody": firstBody, "draftBody": draftBody,
            "draftTitle": draftTitle, "expectedQuestion": recovered?.referencePrompt ?? ""
        ], in: nil, contentWorld: .page)
        guard let status = answer as? String else { throw ProductTestError.stage("missing-ui-result") }
        // Only whitelisted diagnostic strings from this fixed local script.
        if status != "PASS" {
            let safeStages = ["bridge", "initial-writer", "seed-ack", "seed-saved", "home", "calendar",
                              "day", "date-write", "writer", "date", "title", "prompt", "draft-ack",
                              "restored", "restored-fields", "commit", "verify-home", "corrupt-alert",
                              "corrupt-block", "unexpected"]
            throw ProductTestError.stage(safeStages.contains(status) ? status : "unexpected")
        }
        if phase == "seed" || phase == "draft-commit" || phase == "verify" {
            let expected = recovered
            try guestIO.sync {
                let paths = try QAPaths.native()
                guard let state = try firstStore(paths).read().value,
                      let owner = state["localGuestId"] as? String else {
                    throw ProductTestError.stage("missing-owner")
                }
                let records = try journalStore(paths).list(guest: owner)
                let count = phase == "seed" ? 1 : 2
                guard records.count == count, records.filter({ $0.body == firstBody }).count == 1,
                      records.filter({ $0.body == draftBody }).count == count - 1 else {
                    throw ProductTestError.stage("journal-count")
                }
                if let expected {
                    guard records.contains(where: {
                        $0.id == expected.id && $0.title == expected.title && $0.body == expected.body &&
                        $0.entryDate == expected.entryDate && $0.referencePrompt == expected.referencePrompt
                    }) else { throw ProductTestError.stage("committed-draft-identity") }
                }
                let snapshot = try draftStore(paths).read().value
                guard snapshot?["draft"] is NSNull else { throw ProductTestError.stage("draft-not-cleared") }
            }
        }
        return "PASS:" + phase
    }

    private static let script = #"""
        const q = selector => document.querySelector(selector);
        const text = (selector, value) => q(selector)?.textContent?.includes(value) === true;
        const button = label => Array.from(document.querySelectorAll("button")).find(e => e.textContent.trim() === label);
        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
        let stage = "unexpected";
        const wait = async (name, predicate) => {
          stage = name;
          const until = Date.now() + 25000;
          while (Date.now() < until) {
            if (predicate()) return;
            await sleep(150);
          }
          throw Error("timeout");
        };
        const click = async (name, find) => {
          await wait(name, () => {const e = find(); return !!e && !e.disabled;});
          find().click();
        };
        const fill = async (name, selector, value) => {
          await wait(name, () => {const e = q(selector); return !!e && !e.disabled && !e.readOnly;});
          const e = q(selector);
          const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, "value").set.call(e, value);
          e.dispatchEvent(new Event("input", {bubbles: true}));
          e.dispatchEvent(new Event("change", {bubbles: true}));
          await wait(name, () => q(selector)?.value === value);
        };
        const saved = () => !!q('[data-testid="shared-saved"]');
        const writer = () => !!q('[data-testid="shared-writer"]');
        const body = 'textarea[aria-label="나에게 남길 칭찬"]';
        const title = 'input[aria-label="제목 (선택)"]';
        const ack = () => q('[data-testid="qa-draft-status"]')?.textContent?.trim() === "임시 저장됨";
        const save = () => q('.writer-layout .ui-button--full');
        try {
          await wait("bridge", () => window.Capacitor?.getPlatform() === "ios" &&
            ["GuestVault", "GuestJournal", "GuestDraft"].every(p => window.Capacitor.isPluginAvailable(p)));
          if (phase === "seed") {
            await wait("initial-writer", writer);
            await fill("initial-writer", body, firstBody);
            await wait("seed-ack", ack);
            await click("seed-saved", save);
            await wait("seed-saved", saved);
          } else if (phase === "draft-write") {
            await wait("home", saved);
            await click("calendar", () => q('button[aria-label="달력으로 보기"]'));
            await click("day", () => q('button[data-date="2026-12-15"]'));
            await click("date-write", () => button("12월 15일의 칭찬 남기기"));
            await wait("writer", writer);
            await wait("date", () => !!q('button[aria-label="일기를 남길 날짜: 2026년 12월 15일"]'));
            await click("title", () => button("제목 추가"));
            await fill("title", title, draftTitle);
            await click("prompt", () => button("어떤 칭찬을 남길지 고민되나요?"));
            await click("prompt", () => q(".ui-prompt-option"));
            await wait("prompt", () => !!q(".writer-selected-prompt"));
            await fill("draft-ack", body, draftBody);
            await wait("draft-ack", ack);
          } else if (phase === "draft-commit") {
            await wait("restored", writer);
            await wait("restored-fields", () => q(body)?.value === draftBody &&
              q(title)?.value === draftTitle && !!q('button[aria-label="일기를 남길 날짜: 2026년 12월 15일"]') &&
              q(".writer-selected-prompt .small-caption")?.textContent === expectedQuestion);
            await click("commit", save);
            await wait("commit", saved);
          } else if (phase === "verify") {
            await wait("verify-home", () => saved() && !writer());
            await wait("verify-home", () => text(".home-artwork-count", "2일의 칭찬"));
          } else if (phase === "corrupt-draft") {
            await wait("corrupt-alert", () => saved() && text('[role="alert"]', "임시 저장을 확인하지 못했어요"));
            await click("corrupt-block", () => q('button[aria-label="칭찬 남기기"]'));
            await sleep(500);
            if (writer() || !saved()) return "corrupt-block";
          } else { return "unexpected"; }
          return "PASS";
        } catch { return stage; }
    """#
}
#endif
