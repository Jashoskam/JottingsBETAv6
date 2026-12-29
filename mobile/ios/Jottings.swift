import SwiftUI
import UniformTypeIdentifiers

struct Note: Identifiable, Codable {
    var id = UUID()
    var text = ""
    var edited = Date()
    var title: String {
        guard let first = text.split(maxSplits: 1, whereSeparator: \.isNewline).first else { return "Untitled" }
        return String(first.prefix(72))
    }
}

struct Markdown: FileDocument {
    static var readableContentTypes: [UTType] { [.plainText, UTType(filenameExtension: "md") ?? .plainText] }
    var text: String
    init(_ text: String) { self.text = text }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents, let source = String(data: data, encoding: .utf8)
        else { throw CocoaError(.fileReadCorruptFile) }
        text = source
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: Data(text.utf8))
    }
}

@MainActor final class Vault: ObservableObject {
    @Published var exporting = false
    @Published var query = ""
    @Published var path: [UUID] = []
    @Published var importing = false
    @Published var notes: [Note] = []
    @Published var error: String?
    private var folder: URL {
        URL.applicationSupportDirectory.appending(path: "Jottings", directoryHint: .isDirectory)
    }
    init() {
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var directory = folder
            var options = URLResourceValues()
            options.isExcludedFromBackup = true
            try directory.setResourceValues(options)
            for file in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            where file.pathExtension == "json" {
                do {
                    let note = try JSONDecoder().decode(Note.self, from: Data(contentsOf: file))
                    guard file.deletingPathExtension().lastPathComponent == note.id.uuidString else {
                        throw CocoaError(.fileReadCorruptFile)
                    }
                    notes.append(note)
                } catch { self.error = "A note could not be read. Its original file was kept." }
            }
        } catch { self.error = error.localizedDescription }
    }
    func save(_ note: Note) {
        do {
            try JSONEncoder().encode(note).write(to: folder.appending(path: note.id.uuidString + ".json"),
                                                  options: [.atomic, .completeFileProtection])
        } catch { self.error = "Changes are unsaved. Export a copy. " + error.localizedDescription }
    }
}

struct Editor: View {
    @Binding var note: Note
    @ObservedObject var vault: Vault
    @Environment(\.scenePhase) private var phase
    var body: some View {
        TextEditor(text: $note.text)
            .padding(.horizontal, 16)
            .navigationTitle(note.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                Button("Export Markdown", systemImage: "square.and.arrow.up") { vault.exporting = true }
            }
            .fileExporter(isPresented: $vault.exporting, document: Markdown(note.text),
                          contentType: UTType(filenameExtension: "md") ?? .plainText, defaultFilename: "Jotting.md") {
                if case .failure(let error) = $0 { vault.error = error.localizedDescription }
            }
            .onChange(of: note.text) { note.edited = Date() }
            .task(id: note.text) {
                do { try await Task.sleep(for: .milliseconds(300)) } catch { return }
                vault.save(note)
            }
            .onDisappear { vault.save(note) }
            .onChange(of: phase) { if phase != .active { vault.save(note) } }
    }
}

@main struct Jottings: App {
    @StateObject private var vault = Vault()
    private func add(_ text: String) {
        let note = Note(text: text)
        vault.notes.append(note)
        vault.save(note)
        vault.query = ""
        vault.path.append(note.id)
    }
    var body: some Scene {
        WindowGroup {
            NavigationStack(path: $vault.path) {
                List {
                    Section("On this device · Export before uninstalling") {
                        ForEach(vault.notes.filter { vault.query.isEmpty || $0.text.localizedCaseInsensitiveContains(vault.query) }
                            .sorted { $0.edited > $1.edited }) { note in
                            NavigationLink(value: note.id) {
                                VStack(alignment: .leading, spacing: 5) {
                                    Text(note.title).font(.headline).lineLimit(1)
                                    Text(note.edited, style: .relative).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
                .overlay {
                    if vault.notes.isEmpty {
                        ContentUnavailableView("Your first note", systemImage: "square.and.pencil",
                                               description: Text("Tap + to write offline or import a Markdown file."))
                    }
                }
                .navigationTitle("Jottings")
                .searchable(text: $vault.query)
                .toolbar {
                    Button("Import", systemImage: "folder") { vault.importing = true }
                    Button("New note", systemImage: "plus") { add("") }
                }
                .navigationDestination(for: UUID.self) { id in
                    if let index = vault.notes.firstIndex(where: { $0.id == id }) {
                        Editor(note: $vault.notes[index], vault: vault)
                    }
                }
                .fileImporter(isPresented: $vault.importing, allowedContentTypes: Markdown.readableContentTypes) { result in
                    do {
                        let url = try result.get()
                        let access = url.startAccessingSecurityScopedResource()
                        defer { if access { url.stopAccessingSecurityScopedResource() } }
                        guard let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 2_097_152
                        else { throw CocoaError(.fileReadTooLarge) }
                        add(try String(contentsOf: url, encoding: .utf8))
                    } catch { vault.error = error.localizedDescription }
                }
            }
            .alert("Jottings", isPresented: Binding(get: { vault.error != nil }, set: { if !$0 { vault.error = nil } })) {
                Button("OK") { vault.error = nil }
            } message: { Text(vault.error ?? "") }
        }
    }
}
