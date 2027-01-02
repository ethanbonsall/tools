import Foundation
import Security

// Key bytes travel only between the local process and the macOS login keychain.
var item: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrAccount as String: "homebase-backup-v1",
    kSecAttrService as String: "Homebase private database backups"
]
func check(_ status: OSStatus) {
    if status != errSecSuccess {
        FileHandle.standardError.write(Data("Keychain status \(status)\n".utf8))
        exit(status == errSecItemNotFound ? 2 : 1)
    }
}
if CommandLine.arguments.last == "create" {
    let value = FileHandle.standardInput.readDataToEndOfFile()
    guard value.count > 1000 else { exit(1) }
    item[kSecValueData as String] = value
    item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    check(SecItemAdd(item as CFDictionary, nil))
} else {
    guard isatty(STDOUT_FILENO) == 0 else { exit(1) }
    item[kSecReturnData as String] = true
    var result: CFTypeRef?
    check(SecItemCopyMatching(item as CFDictionary, &result))
    guard let value = result as? Data else { exit(1) }
    FileHandle.standardOutput.write(value)
}
